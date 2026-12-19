import { LOCKED_WRAPPER_VERSION } from './constants'
import { createId } from './ids'
import { balanceInstallments } from './payments'
import type {
  AddOn,
  CrewCandidate,
  FormField,
  ProjectTemplate,
  ServicePackage,
  TemplateService,
} from './types'

export function blankPackage(serviceId: string): ServicePackage {
  return {
    id: createId('pkg'),
    name: '',
    price: null,
    currency: 'ILS',
    vatMode: 'inclusive',
    includedServiceIds: [serviceId],
    rows: [],
  }
}

export function blankService(): TemplateService {
  return { id: createId('svc'), name: '', packages: [] }
}

export function blankAddon(serviceId: string): AddOn {
  return {
    id: createId('addon'),
    serviceId,
    name: '',
    description: '',
    price: null,
    calcMethod: 'fixed',
    availablePackageIds: [],
    changesCrewScope: false,
    contractClauseId: null,
  }
}

export function blankCrew(): CrewCandidate {
  return {
    id: createId('crew'),
    priority: 1,
    source: 'manual',
    role: '',
    name: '',
    phone: '',
    partnerUid: '',
    serviceIds: [],
    packageIds: [],
    addonIds: [],
  }
}

export function blankTemplate(input: { studioId: string; createdByUid: string }): ProjectTemplate {
  return {
    studioId: input.studioId,
    createdByUid: input.createdByUid,
    name: '',
    status: 'draft',
    services: [],
    addons: [],
    smartPricing: {
      travel: { enabled: false, amountPerKm: null, beyondKm: null, excludedRegions: [] },
      overtime: { enabled: false, amountPerHour: null, afterTime: '22:00' },
      splitLocation: { enabled: false, amount: null, minutesThreshold: 30 },
      custom: [],
    },
    advancedRules: [],
    crew: [],
    collectionModel: 'percentage',
    installments: [],
    paymentMethods: {
      bank: { enabled: false, bankName: '', branch: '', account: '', accountName: '' },
      bit: { enabled: false, phone: '' },
      paybox: { enabled: false, phone: '' },
      checkoutLink: { enabled: false, url: '' },
    },
    contract: {
      customIntro: '',
      disclaimerAccepted: false,
      lockedWrapperVersion: LOCKED_WRAPPER_VERSION,
      blocks: [],
    },
    questionnaire: { sections: [] },
    tasks: [],
    wizardStep: 0,
    revision: 1,
  }
}

function asArray<T>(value: T[] | undefined): T[] {
  return Array.isArray(value) ? value : []
}

function withCrewPriority(crew: CrewCandidate[]) {
  const seen = new Map<string, number>()
  return crew.map((member) => {
    const key = member.role.trim() || member.id
    const priority = (seen.get(key) || 0) + 1
    seen.set(key, priority)
    return { ...member, priority }
  })
}

export function normalizeTemplate(raw: Partial<ProjectTemplate> & { studioId?: string; createdByUid?: string }): ProjectTemplate {
  const base = blankTemplate({
    studioId: raw.studioId || '',
    createdByUid: raw.createdByUid || '',
  })
  const services = asArray(raw.services).map((service) => ({
    ...service,
    packages: asArray(service.packages).map((pkg) => ({
      ...pkg,
      currency: 'ILS' as const,
      includedServiceIds: asArray(pkg.includedServiceIds),
      rows: asArray(pkg.rows),
    })),
  }))
  const collectionModel = raw.collectionModel || base.collectionModel
  const installments = balanceInstallments(
    asArray(raw.installments).map((item) => ({
      ...item,
      model:
        collectionModel === 'fixed'
          ? 'fixed'
          : collectionModel === 'percentage'
            ? 'percentage'
            : item.model || 'percentage',
    })),
    collectionModel,
  )
  return {
    ...base,
    ...raw,
    studioId: raw.studioId || base.studioId,
    createdByUid: raw.createdByUid || base.createdByUid,
    name: raw.name || '',
    status: raw.status || 'draft',
    services,
    addons: asArray(raw.addons).map((addon) => ({
      ...addon,
      availablePackageIds: asArray(addon.availablePackageIds),
    })),
    smartPricing: {
      ...base.smartPricing,
      ...raw.smartPricing,
      travel: {
        ...base.smartPricing.travel,
        ...raw.smartPricing?.travel,
        excludedRegions: asArray(raw.smartPricing?.travel?.excludedRegions),
      },
      overtime: { ...base.smartPricing.overtime, ...raw.smartPricing?.overtime },
      splitLocation: { ...base.smartPricing.splitLocation, ...raw.smartPricing?.splitLocation },
      custom: asArray(raw.smartPricing?.custom),
    },
    advancedRules: asArray(raw.advancedRules).map((rule) => ({
      ...rule,
      basedOnRuleIds: asArray(rule.basedOnRuleIds),
    })),
    crew: withCrewPriority(asArray(raw.crew).map((member) => ({
      ...blankCrew(),
      ...member,
      serviceIds: asArray(member.serviceIds),
      packageIds: asArray(member.packageIds),
      addonIds: asArray(member.addonIds),
    }))),
    collectionModel,
    installments,
    paymentMethods: {
      bank: { ...base.paymentMethods.bank, ...raw.paymentMethods?.bank },
      bit: { ...base.paymentMethods.bit, ...raw.paymentMethods?.bit },
      paybox: { ...base.paymentMethods.paybox, ...raw.paymentMethods?.paybox },
      checkoutLink: { ...base.paymentMethods.checkoutLink, ...raw.paymentMethods?.checkoutLink },
    },
    contract: {
      ...base.contract,
      ...raw.contract,
      blocks: asArray(raw.contract?.blocks),
    },
    questionnaire: {
      sections: asArray(raw.questionnaire?.sections).map((section) => ({
        ...section,
        fields: asArray(section.fields).map((field: FormField) => ({
          ...field,
          options: asArray(field.options),
          repeaterColumns: asArray(field.repeaterColumns),
        })),
      })),
    },
    tasks: asArray(raw.tasks),
    wizardStep: Number.isInteger(raw.wizardStep) ? Math.min(5, Math.max(0, raw.wizardStep || 0)) : 0,
    revision: Number.isInteger(raw.revision) && (raw.revision || 0) > 0 ? raw.revision! : 1,
  }
}

export function persistableTemplate(template: ProjectTemplate) {
  const normalized = normalizeTemplate(template)
  const copy = structuredClone(normalized) as ProjectTemplate & Record<string, unknown>
  delete copy.id
  delete copy.createdAtMs
  delete copy.updatedAtMs
  return JSON.parse(JSON.stringify(copy)) as Omit<ProjectTemplate, 'id' | 'createdAtMs' | 'updatedAtMs'>
}
