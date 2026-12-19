import { ruleHealth } from './pricing'
import { scheduleIssues } from './payments'
import { conditionTargetsMissing } from './questionnaire'
import type { ProjectTemplate } from './types'

export interface TemplateIssue {
  level: 'block' | 'warn'
  step: number
  message: string
}

function phoneOk(value: string) {
  return value.replace(/\D/g, '').length >= 9
}

export function inspectTemplate(template: ProjectTemplate): TemplateIssue[] {
  const issues: TemplateIssue[] = []
  const block = (step: number, message: string) => issues.push({ level: 'block', step, message })
  const warn = (step: number, message: string) => issues.push({ level: 'warn', step, message })

  if (!template.name.trim()) block(0, 'חסר שם לתבנית')
  if (template.services.length === 0) block(0, 'יש להוסיף לפחות שירות אחד')

  template.services.forEach((service) => {
    if (!service.name.trim()) block(0, 'לאחד השירותים חסר שם')
    if (service.packages.length === 0) {
      block(1, `לשירות "${service.name || 'ללא שם'}" חסרה חבילה`)
    }
    service.packages.forEach((pkg) => {
      const label = pkg.name || 'ללא שם'
      if (!pkg.name.trim()) block(1, 'לחבילה חסר שם')
      if (pkg.price == null || !Number.isFinite(pkg.price) || pkg.price < 0) {
        block(1, `לחבילה "${label}" חסר מחיר`)
      } else if (pkg.price === 0) {
        warn(1, `החבילה "${label}" במחיר 0`)
      }
      if (pkg.vatMode !== 'inclusive' && pkg.vatMode !== 'exclusive') {
        block(1, `לחבילה "${label}" חסר אופן הצגת מע״מ`)
      }
      if (pkg.includedServiceIds.length === 0) {
        block(1, `לחבילה "${label}" חסרים שירותים כלולים`)
      }
    })
  })

  template.addons.forEach((addon) => {
    if (!addon.name.trim()) block(1, 'לתוספת חסר שם')
    if (addon.calcMethod !== 'requires_photographer_approval' && (addon.price == null || addon.price < 0)) {
      block(1, `לתוספת "${addon.name || 'ללא שם'}" חסר מחיר`)
    }
    if (!addon.serviceId) block(1, `התוספת "${addon.name || 'ללא שם'}" לא שויכה לשירות`)
  })

  const health = ruleHealth(template.advancedRules)
  Object.values(health).forEach((value) => {
    if (value === 'conflict') block(1, 'יש כלל תמחור מתנגש')
    if (value === 'cycle') block(1, 'יש לולאה בכללי התמחור')
  })
  if (template.smartPricing.travel.enabled) {
    if (template.smartPricing.travel.amountPerKm == null || template.smartPricing.travel.beyondKm == null) {
      block(1, 'לתוספת הנסיעה חסרים סכום או מרחק')
    }
  }
  if (template.smartPricing.overtime.enabled && template.smartPricing.overtime.amountPerHour == null) {
    block(1, 'לשעות הנוספות חסר סכום')
  }
  if (template.smartPricing.splitLocation.enabled && template.smartPricing.splitLocation.amount == null) {
    block(1, 'לתוספת פיצול המיקומים חסר סכום')
  }
  template.smartPricing.custom.forEach((rule) => {
    if (rule.enabled && (!rule.label.trim() || rule.amount == null)) {
      block(1, 'לתמחור חכם מותאם חסרים שם או סכום')
    }
  })

  template.crew.forEach((member) => {
    if (!member.role.trim()) block(1, 'לאיש צוות חסר תפקיד')
    if (!member.name.trim() && !member.phone.trim()) block(1, 'לאיש צוות חסר שם או טלפון')
    if (member.packageIds.length === 0) warn(1, `איש הצוות "${member.name || member.role || 'ללא שם'}" לא שויך לחבילה`)
  })
  if (template.crew.length === 0) warn(1, 'לא שובץ צוות')

  scheduleIssues(template.installments, template.collectionModel).forEach((message) => block(2, message))
  const methods = template.paymentMethods
  const methodReady =
    (methods.bank.enabled && methods.bank.bankName.trim() && methods.bank.account.trim()) ||
    (methods.bit.enabled && phoneOk(methods.bit.phone)) ||
    (methods.paybox.enabled && phoneOk(methods.paybox.phone)) ||
    (methods.checkoutLink.enabled && /^https:\/\/\S+/i.test(methods.checkoutLink.url.trim()))
  if (!methodReady) block(2, 'יש להגדיר אמצעי תשלום אחד לפחות עם פרטים')

  if (!template.contract.disclaimerAccepted) block(3, 'יש לאשר שאין כאן ייעוץ משפטי')
  template.contract.blocks.forEach((clause) => {
    if (!clause.title.trim() || !clause.body.trim()) block(3, 'לסעיף בחוזה חסרה כותרת או טקסט')
  })

  const fieldIds = new Set(template.questionnaire.sections.flatMap((section) => section.fields.map((field) => field.id)))
  const packageIds = new Set(template.services.flatMap((service) => service.packages.map((pkg) => pkg.id)))
  template.questionnaire.sections.forEach((section) => {
    if (!section.title.trim()) block(4, 'למקטע בשאלון חסרה כותרת')
    section.fields.forEach((field) => {
      if (!field.label.trim()) block(4, 'לשדה בשאלון חסרה תווית')
      if (conditionTargetsMissing(field.condition, fieldIds, packageIds)) {
        block(4, `תנאי התצוגה של "${field.label || 'שדה'}" מפנה לשדה או לחבילה שכבר לא קיימים`)
      }
    })
  })
  if (template.questionnaire.sections.length === 0) warn(4, 'אין שאלון ללקוח')

  template.tasks.forEach((task) => {
    if (!task.title.trim()) block(4, 'למשימה פנימית חסרה כותרת')
  })
  if (template.tasks.length === 0) warn(4, 'אין משימות הכנה פנימיות')

  return issues
}

export function blockingIssues(template: ProjectTemplate) {
  return inspectTemplate(template).filter((issue) => issue.level === 'block')
}
