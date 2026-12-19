import { CONTRACT_VARIABLES, LEGAL_DISCLAIMER, LOCKED_WRAPPER_VERSION } from './constants'
import type { ContractBlock, ContractScope, EventSnapshot, ProjectTemplate } from './types'

export { LEGAL_DISCLAIMER, LOCKED_WRAPPER_VERSION }

const WRAPPER = [
  'הצדדים: {{client_name}} מזמין/ה את שירותי הצילום של {{studio_name}} לאירוע בתאריך {{event_date}}.',
  'התמורה: עבור {{package_name}} ישולם {{package_price}}, לפי לוח התשלומים: {{payment_schedule}}.',
  'אחריות: הסטודיו אחראי לביצוע השירות כפי שתואר בהצעה. נזק מכוון לרכוש הסטודיו יחול על הגורם שגרם לו.',
  'חתימות: ההתקשרות נכנסת לתוקף לאחר אישור שני הצדדים.',
]

export function lockedWrapper() {
  return {
    version: LOCKED_WRAPPER_VERSION,
    paragraphs: [...WRAPPER],
    disclaimer: LEGAL_DISCLAIMER,
  }
}

export function interpolate(body: string, vars: Record<string, string | number | null | undefined>) {
  return body.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, (match, key: string) => {
    if (!CONTRACT_VARIABLES.some((item) => item.id === key)) return match
    const value = vars[key]
    if (value == null || value === '') return match
    return String(value)
  })
}

export function blockApplies(
  scope: ContractScope,
  selection: { serviceIds: string[]; packageIds: string[]; addonIds: string[] },
) {
  if (scope.kind === 'global') return true
  if (scope.kind === 'service') return selection.serviceIds.includes(scope.serviceId)
  if (scope.kind === 'package') return selection.packageIds.includes(scope.packageId)
  return selection.addonIds.includes(scope.addonId)
}

export function applicableBlocks(
  blocks: ContractBlock[],
  selection: { serviceIds: string[]; packageIds: string[]; addonIds: string[] },
) {
  return blocks.filter((block) => blockApplies(block.scope, selection))
}

export function renderContract(
  template: Pick<ProjectTemplate, 'contract'>,
  vars: Record<string, string | number | null | undefined>,
  selection: { serviceIds: string[]; packageIds: string[]; addonIds: string[] },
  overrides: Record<string, string> = {},
) {
  const wrapper = lockedWrapper()
  const blocks = applicableBlocks(template.contract.blocks, selection).map((block) => ({
    id: block.id,
    title: block.title,
    body: interpolate(overrides[block.id] ?? block.body, vars),
    scope: block.scope,
  }))
  return {
    disclaimer: wrapper.disclaimer,
    intro: interpolate(template.contract.customIntro, vars),
    wrapper: wrapper.paragraphs.map((paragraph) => interpolate(paragraph, vars)),
    blocks,
  }
}

export function renderSnapshotContract(
  snapshot: EventSnapshot,
  vars: Record<string, string | number | null | undefined>,
) {
  const selectedPackages = new Set(snapshot.selectedPackageIds)
  const serviceIds = snapshot.templateSnapshot.services
    .filter((service) => service.packages.some((pkg) => selectedPackages.has(pkg.id)))
    .map((service) => service.id)
  return renderContract(
    snapshot.templateSnapshot,
    vars,
    {
      serviceIds,
      packageIds: snapshot.selectedPackageIds,
      addonIds: snapshot.selectedAddonIds,
    },
    snapshot.contractOverrides,
  )
}

/** Event-only clause edit. The parent template object is not referenced or changed. */
export function editSnapshotClause(snapshot: EventSnapshot, blockId: string, body: string): EventSnapshot {
  return {
    ...snapshot,
    contractOverrides: { ...snapshot.contractOverrides, [blockId]: body },
  }
}
