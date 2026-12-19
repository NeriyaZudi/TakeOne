/**
 * Project templates are reusable studio setup. They are not events.
 * An event, quote, or contract stores an EventSnapshot: a deep copy taken
 * at creation time. Later template edits must not change that copy.
 * Replacing a snapshot with a newer template revision is a separate,
 * explicit action (`applyTemplateToSnapshot`).
 */

export type TemplateStatus = 'draft' | 'active' | 'disabled'

export type VatMode = 'inclusive' | 'exclusive'

export type AddonCalcMethod =
  | 'fixed'
  | 'per_hour'
  | 'per_unit'
  | 'requires_photographer_approval'

export type PackageRowPreset =
  | 'client_description'
  | 'hours_scope'
  | 'crew'
  | 'deliverables'
  | 'delivery_times'
  | 'special_terms'
  | 'custom'

export interface PackageRow {
  id: string
  preset: PackageRowPreset
  customLabel: string
  value: string
}

export interface ServicePackage {
  id: string
  name: string
  price: number | null
  currency: 'ILS'
  vatMode: VatMode
  /** Service ids billed on this package. Used later for receipts. */
  includedServiceIds: string[]
  rows: PackageRow[]
}

export interface TemplateService {
  id: string
  name: string
  packages: ServicePackage[]
}

export interface AddOn {
  id: string
  serviceId: string
  name: string
  description: string
  price: number | null
  calcMethod: AddonCalcMethod
  /** Empty means every package of the service. */
  availablePackageIds: string[]
  changesCrewScope: boolean
  contractClauseId: string | null
}

export interface TravelSurchargeRule {
  enabled: boolean
  amountPerKm: number | null
  beyondKm: number | null
  excludedRegions: string[]
}

export interface OvertimeRule {
  enabled: boolean
  amountPerHour: number | null
  /** 24-hour HH:mm */
  afterTime: string
}

export interface SplitLocationRule {
  enabled: boolean
  amount: number | null
  minutesThreshold: number | null
}

export type SmartUnit = 'fixed' | 'per_km' | 'per_hour' | 'per_guest'

export interface CustomSmartRule {
  id: string
  enabled: boolean
  label: string
  amount: number | null
  unit: SmartUnit
}

export interface SmartPricing {
  travel: TravelSurchargeRule
  overtime: OvertimeRule
  splitLocation: SplitLocationRule
  custom: CustomSmartRule[]
}

export type PricingVariable =
  | 'distance_km'
  | 'guest_count'
  | 'days_until_event'
  | 'shooting_hours'

export type PricingOperator = '>' | '<' | '='

export type PricingEffect =
  | 'add_fixed'
  | 'add_per_unit'
  | 'add_percent'
  | 'override_minimum'

export interface AdvancedPricingRule {
  id: string
  variable: PricingVariable
  operator: PricingOperator
  threshold: number
  effect: PricingEffect
  amount: number
  /** Other rule ids a percent is calculated after. Cycles are invalid. */
  basedOnRuleIds: string[]
}

export type CrewSource = 'partner' | 'phone_contact' | 'manual'

export interface CrewCandidate {
  id: string
  /** 1 is offered first. Later numbers are fallbacks. */
  priority: number
  source: CrewSource
  role: string
  name: string
  phone: string
  partnerUid: string
  serviceIds: string[]
  packageIds: string[]
  addonIds: string[]
}

export type CollectionModel = 'percentage' | 'fixed' | 'hybrid'

export type PaymentMilestone =
  | 'on_contract_approval'
  | 'days_before_event'
  | 'on_event_day'
  | 'on_deliverable_approval'

export type PayeeRole = 'photographer' | 'editor' | 'vendor'

export interface Installment {
  id: string
  label: string
  /** Percentage and fixed can mix only in hybrid mode. The last row is the balance. */
  model: 'percentage' | 'fixed'
  percentage: number | null
  amount: number | null
  isBalance: boolean
  milestone: PaymentMilestone
  daysBeforeEvent: number | null
  payeeName: string
  payeeRole: PayeeRole
  requireClientPaymentReport: boolean
}

export interface BankDetails {
  enabled: boolean
  bankName: string
  branch: string
  account: string
  accountName: string
}

export interface PhonePayment {
  enabled: boolean
  phone: string
}

export interface CheckoutLink {
  enabled: boolean
  url: string
}

export interface PaymentMethods {
  bank: BankDetails
  bit: PhonePayment
  paybox: PhonePayment
  checkoutLink: CheckoutLink
}

export type ContractScope =
  | { kind: 'global' }
  | { kind: 'service'; serviceId: string }
  | { kind: 'package'; packageId: string }
  | { kind: 'addon'; addonId: string }

export interface ContractBlock {
  id: string
  title: string
  body: string
  scope: ContractScope
}

export interface ContractTemplate {
  customIntro: string
  disclaimerAccepted: boolean
  lockedWrapperVersion: string
  blocks: ContractBlock[]
}

export type FieldType =
  | 'instruction'
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'email'
  | 'phone'
  | 'date'
  | 'time'
  | 'single_choice'
  | 'multi_choice'
  | 'yes_no'
  | 'location'
  | 'repeater'

export type ConditionSource = 'event_type' | 'package' | 'answer'

export interface FieldCondition {
  source: ConditionSource
  fieldId: string
  equals: string
}

export interface RepeaterColumn {
  id: string
  label: string
  type: 'short_text' | 'phone'
}

export interface FormField {
  id: string
  type: FieldType
  label: string
  helperText: string
  required: boolean
  allowNotApplicable: boolean
  defaultValue: string
  numberKind: 'int' | 'decimal'
  min: number | null
  max: number | null
  options: string[]
  allowOther: boolean
  repeaterItemLabel: string
  repeaterColumns: RepeaterColumn[]
  condition: FieldCondition | null
}

export interface FormSection {
  id: string
  title: string
  presetKey: string | null
  fields: FormField[]
}

export type TaskStage = 'pre_questionnaire' | 'answer_review' | 'pre_event'
export type DueAnchor = 'event_date' | 'approval'

export interface TaskTemplate {
  id: string
  title: string
  stage: TaskStage
  assignee: string
  dueAnchor: DueAnchor
  offsetDays: number
  blockedOnCoupleInput: boolean
}

export type QuestionnaireStatus =
  | 'draft'
  | 'sent'
  | 'in_progress'
  | 'received'
  | 'needs_completion'

export interface ProjectTemplate {
  id?: string
  studioId: string
  createdByUid: string
  name: string
  status: TemplateStatus
  services: TemplateService[]
  addons: AddOn[]
  smartPricing: SmartPricing
  advancedRules: AdvancedPricingRule[]
  crew: CrewCandidate[]
  collectionModel: CollectionModel
  installments: Installment[]
  paymentMethods: PaymentMethods
  contract: ContractTemplate
  questionnaire: { sections: FormSection[] }
  tasks: TaskTemplate[]
  wizardStep: number
  revision: number
  createdAtMs?: number
  updatedAtMs?: number
}

export type InstallmentStatus =
  | 'pending'
  | 'submitted_awaiting_approval'
  | 'approved_no_invoice'
  | 'approved_invoiced'

export interface PaymentPayer {
  name: string
  amount: number
  date: string
  method: string
  idNumber: string
}

export interface InstallmentState {
  installmentId: string
  status: InstallmentStatus
  report: PaymentPayer[] | null
}

export interface TaskState {
  taskId: string
  status: 'open' | 'blocked' | 'done'
  blockedOnCoupleInput: boolean
}

/**
 * Frozen event copy. `templateSnapshot` is the template as it was when the
 * event was created (or when a user explicitly applied a newer revision).
 * Operational fields (answers, payment status, clause overrides) live beside
 * it and are the only things a normal save may change.
 */
export interface EventSnapshot {
  id?: string
  studioId: string
  sourceTemplateId: string
  sourceRevision: number
  createdByUid: string
  templateSnapshot: Omit<ProjectTemplate, 'id' | 'createdAtMs' | 'updatedAtMs'>
  clientName: string | null
  eventDate: string | null
  selectedPackageIds: string[]
  selectedAddonIds: string[]
  paymentStates: InstallmentState[]
  questionnaireStatus: QuestionnaireStatus
  answers: Record<string, unknown>
  taskStates: TaskState[]
  /** Clause text edited for this event only. Keys are block ids. */
  contractOverrides: Record<string, string>
  applyRevision: {
    confirmed: true
    byUid: string
    fromRevision: number
    toRevision: number
  } | null
}

export interface QuoteContext {
  distance_km?: number
  guest_count?: number
  days_until_event?: number
  shooting_hours?: number
  region?: string
  endTime?: string
  travelMinutesBetweenVenues?: number
}
