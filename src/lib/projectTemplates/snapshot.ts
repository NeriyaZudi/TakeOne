import { normalizeTemplate, persistableTemplate } from './defaults'
import { createId } from './ids'
import { initialPaymentStates } from './payments'
import type { ContractScope, EventSnapshot, FieldCondition, ProjectTemplate } from './types'

export function freezeTemplate(template: ProjectTemplate) {
  return persistableTemplate(template)
}

export function buildEventSnapshot(
  template: ProjectTemplate,
  meta: {
    createdByUid: string
    clientName?: string | null
    eventDate?: string | null
    selectedPackageIds?: string[]
    selectedAddonIds?: string[]
  },
): EventSnapshot {
  const source = normalizeTemplate(template)
  if (!source.id) throw new Error('לתבנית חסר מזהה')
  return {
    studioId: source.studioId,
    sourceTemplateId: source.id,
    sourceRevision: source.revision,
    createdByUid: meta.createdByUid,
    templateSnapshot: freezeTemplate(source),
    clientName: meta.clientName?.trim() || null,
    eventDate: meta.eventDate || null,
    selectedPackageIds: [...(meta.selectedPackageIds || [])],
    selectedAddonIds: [...(meta.selectedAddonIds || [])],
    paymentStates: initialPaymentStates(source.installments),
    questionnaireStatus: 'draft',
    answers: {},
    taskStates: source.tasks.map((task) => ({
      taskId: task.id,
      status: task.blockedOnCoupleInput ? 'blocked' : 'open',
      blockedOnCoupleInput: task.blockedOnCoupleInput,
    })),
    contractOverrides: {},
    applyRevision: null,
  }
}

export function applyTemplateToSnapshot(
  snapshot: EventSnapshot,
  template: ProjectTemplate,
  action: { confirmed: boolean; byUid: string },
): EventSnapshot {
  if (!action.confirmed) {
    throw new Error('עדכון אירוע קיים דורש אישור מפורש')
  }
  if (!template.id || template.id !== snapshot.sourceTemplateId) {
    throw new Error('אפשר להחיל רק את תבנית המקור')
  }
  if (template.revision <= snapshot.sourceRevision) {
    throw new Error('האירוע כבר מעודכן לגרסה הזו')
  }
  return {
    ...snapshot,
    sourceRevision: template.revision,
    templateSnapshot: freezeTemplate(template),
    applyRevision: {
      confirmed: true,
      byUid: action.byUid,
      fromRevision: snapshot.sourceRevision,
      toRevision: template.revision,
    },
  }
}

function remapScope(
  scope: ContractScope,
  maps: { services: Map<string, string>; packages: Map<string, string>; addons: Map<string, string> },
): ContractScope {
  if (scope.kind === 'service') return { kind: 'service', serviceId: maps.services.get(scope.serviceId) || scope.serviceId }
  if (scope.kind === 'package') return { kind: 'package', packageId: maps.packages.get(scope.packageId) || scope.packageId }
  if (scope.kind === 'addon') return { kind: 'addon', addonId: maps.addons.get(scope.addonId) || scope.addonId }
  return { kind: 'global' }
}

function remapCondition(
  condition: FieldCondition | null,
  fields: Map<string, string>,
  packages: Map<string, string>,
): FieldCondition | null {
  if (!condition) return null
  if (condition.source === 'answer') {
    return { ...condition, fieldId: fields.get(condition.fieldId) || condition.fieldId }
  }
  if (condition.source === 'package') {
    return { ...condition, equals: packages.get(condition.equals) || condition.equals }
  }
  return { ...condition }
}

export function duplicateTemplate(template: ProjectTemplate): ProjectTemplate {
  const source = normalizeTemplate(structuredClone(template))
  const services = new Map(source.services.map((service) => [service.id, createId('svc')]))
  const packages = new Map<string, string>()
  source.services.forEach((service) => {
    service.packages.forEach((pkg) => packages.set(pkg.id, createId('pkg')))
  })
  const addons = new Map(source.addons.map((addon) => [addon.id, createId('addon')]))
  const blocks = new Map(source.contract.blocks.map((block) => [block.id, createId('block')]))
  const fields = new Map<string, string>()
  source.questionnaire.sections.forEach((section) => {
    section.fields.forEach((field) => fields.set(field.id, createId('field')))
  })
  const rules = new Map(source.advancedRules.map((rule) => [rule.id, createId('rule')]))
  const maps = { services, packages, addons }

  const copy: ProjectTemplate = {
    ...source,
    id: undefined,
    name: source.name ? `${source.name} (עותק)` : 'עותק',
    status: 'draft',
    revision: 1,
    wizardStep: 0,
    createdAtMs: undefined,
    updatedAtMs: undefined,
    services: source.services.map((service) => ({
      ...service,
      id: services.get(service.id) || service.id,
      packages: service.packages.map((pkg) => ({
        ...pkg,
        id: packages.get(pkg.id) || pkg.id,
        includedServiceIds: pkg.includedServiceIds.map((id) => services.get(id) || id),
        rows: pkg.rows.map((row) => ({ ...row, id: createId('row') })),
      })),
    })),
    addons: source.addons.map((addon) => ({
      ...addon,
      id: addons.get(addon.id) || addon.id,
      serviceId: services.get(addon.serviceId) || addon.serviceId,
      availablePackageIds: addon.availablePackageIds.map((id) => packages.get(id) || id),
      contractClauseId: addon.contractClauseId ? blocks.get(addon.contractClauseId) || addon.contractClauseId : null,
    })),
    smartPricing: {
      ...source.smartPricing,
      custom: source.smartPricing.custom.map((rule) => ({ ...rule, id: createId('smart') })),
    },
    advancedRules: source.advancedRules.map((rule) => ({
      ...rule,
      id: rules.get(rule.id) || rule.id,
      basedOnRuleIds: rule.basedOnRuleIds.map((id) => rules.get(id) || id),
    })),
    crew: source.crew.map((member) => ({
      ...member,
      id: createId('crew'),
      serviceIds: member.serviceIds.map((id) => services.get(id) || id),
      packageIds: member.packageIds.map((id) => packages.get(id) || id),
      addonIds: member.addonIds.map((id) => addons.get(id) || id),
    })),
    installments: source.installments.map((item) => ({ ...item, id: createId('pay') })),
    contract: {
      ...source.contract,
      blocks: source.contract.blocks.map((block) => ({
        ...block,
        id: blocks.get(block.id) || block.id,
        scope: remapScope(block.scope, maps),
      })),
    },
    questionnaire: {
      sections: source.questionnaire.sections.map((section) => ({
        ...section,
        id: createId('sec'),
        fields: section.fields.map((field) => ({
          ...field,
          id: fields.get(field.id) || field.id,
          repeaterColumns: field.repeaterColumns.map((column) => ({ ...column, id: createId('col') })),
          condition: remapCondition(field.condition, fields, packages),
        })),
      })),
    },
    tasks: source.tasks.map((task) => ({ ...task, id: createId('task') })),
  }
  return normalizeTemplate(copy)
}
