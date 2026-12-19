import type { FieldCondition, FormField, FormSection, QuestionnaireStatus, TaskTemplate } from './types'
import { createId } from './ids'

export function blankField(type: FormField['type'] = 'short_text'): FormField {
  return {
    id: createId('field'),
    type,
    label: '',
    helperText: '',
    required: type !== 'instruction',
    allowNotApplicable: false,
    defaultValue: '',
    numberKind: 'int',
    min: null,
    max: null,
    options: type === 'single_choice' || type === 'multi_choice' ? [''] : [],
    allowOther: false,
    repeaterItemLabel: 'פריט',
    repeaterColumns:
      type === 'repeater'
        ? [
            { id: createId('col'), label: 'שם', type: 'short_text' },
            { id: createId('col'), label: 'טלפון', type: 'phone' },
          ]
        : [],
    condition: null,
  }
}

export function blankSection(title = ''): FormSection {
  return { id: createId('sec'), title, presetKey: null, fields: [] }
}

function field(type: FormField['type'], label: string, extras: Partial<FormField> = {}): FormField {
  return { ...blankField(type), label, ...extras, id: createId('field') }
}

export function questionnairePresets(): FormSection[] {
  const outdoor = field('yes_no', 'יש צילום חוץ?', { required: true })
  return [
    {
      id: createId('sec'),
      title: 'פרטי הזוג והאירוע',
      presetKey: 'couple',
      fields: [
        field('short_text', 'שמות בני הזוג', { required: true }),
        field('phone', 'טלפון ליצירת קשר', { required: true }),
        field('email', 'אימייל', { required: true }),
        field('date', 'תאריך האירוע', { required: true }),
        field('number', 'מספר אורחים משוער', { numberKind: 'int', min: 0, max: 5000 }),
      ],
    },
    {
      id: createId('sec'),
      title: 'כתובות וניווט',
      presetKey: 'addresses',
      fields: [
        field('location', 'כתובת האולם / מקום האירוע', { required: true }),
        outdoor,
        field('location', 'כתובת צילום החוץ', {
          condition: { source: 'answer', fieldId: outdoor.id, equals: 'true' },
        }),
      ],
    },
    {
      id: createId('sec'),
      title: 'לוח זמנים',
      presetKey: 'milestones',
      fields: [
        field('time', 'תחילת צילומי הכנות'),
        field('time', 'טקס'),
        field('time', 'כניסה לריקודים'),
        field('instruction', 'ציינו שעות משוערות. אפשר לעדכן שוב קרוב לאירוע.'),
      ],
    },
    {
      id: createId('sec'),
      title: 'העדפות ורשימת שוטים',
      presetKey: 'preferences',
      fields: [
        field('long_text', 'רגעים שחשוב לכם שלא נפספס'),
        field('multi_choice', 'סגנון עריכה', {
          options: ['טבעי', 'דרמטי', 'בהיר ואוורירי'],
          allowOther: true,
        }),
      ],
    },
    {
      id: createId('sec'),
      title: 'אנשי קשר וספקים',
      presetKey: 'contacts',
      fields: [
        field('repeater', 'ספקים לתיאום', {
          repeaterItemLabel: 'ספק',
          repeaterColumns: [
            { id: createId('col'), label: 'שם ותפקיד', type: 'short_text' },
            { id: createId('col'), label: 'טלפון', type: 'phone' },
          ],
        }),
      ],
    },
  ]
}

export function recommendedTasks(): TaskTemplate[] {
  return [
    {
      id: createId('task'),
      title: 'לשלוח שאלון לזוג',
      stage: 'pre_questionnaire',
      assignee: '',
      dueAnchor: 'approval',
      offsetDays: 1,
      blockedOnCoupleInput: false,
    },
    {
      id: createId('task'),
      title: 'לעבור על תשובות השאלון',
      stage: 'answer_review',
      assignee: '',
      dueAnchor: 'event_date',
      offsetDays: -7,
      blockedOnCoupleInput: true,
    },
    {
      id: createId('task'),
      title: 'שיחת תיאום לפני האירוע',
      stage: 'pre_event',
      assignee: '',
      dueAnchor: 'event_date',
      offsetDays: -2,
      blockedOnCoupleInput: true,
    },
  ]
}

export function isFieldVisible(
  fieldToCheck: FormField,
  ctx: { eventType?: string; selectedPackageIds?: string[]; answers?: Record<string, unknown> },
) {
  const condition = fieldToCheck.condition
  if (!condition) return true
  if (condition.source === 'event_type') return (ctx.eventType || '') === condition.equals
  if (condition.source === 'package') return (ctx.selectedPackageIds || []).includes(condition.equals)
  return String(ctx.answers?.[condition.fieldId] ?? '') === condition.equals
}

export function validateAnswer(fieldToCheck: FormField, value: unknown, notApplicable = false) {
  if (fieldToCheck.type === 'instruction') return null
  if (notApplicable && fieldToCheck.allowNotApplicable) return null
  const empty =
    value == null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0) ||
    (fieldToCheck.type === 'location' && !(value as { address?: string }).address)
  if (fieldToCheck.required && empty) return 'שדה חובה'
  if (empty) return null
  if (fieldToCheck.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) {
    return 'אימייל לא תקין'
  }
  if (fieldToCheck.type === 'phone' && !isPhone(String(value))) return 'טלפון לא תקין'
  if (fieldToCheck.type === 'number') {
    const numeric = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(numeric)) return 'יש להזין מספר'
    if (fieldToCheck.numberKind === 'int' && !Number.isInteger(numeric)) return 'יש להזין מספר שלם'
    if (fieldToCheck.min != null && numeric < fieldToCheck.min) return `המינימום הוא ${fieldToCheck.min}`
    if (fieldToCheck.max != null && numeric > fieldToCheck.max) return `המקסימום הוא ${fieldToCheck.max}`
  }
  if (fieldToCheck.type === 'location') {
    const location = value as { address?: string; lat?: number | null; lng?: number | null }
    if ((location.lat == null) !== (location.lng == null)) return 'יש לסמן גם קו רוחב וגם קו אורך'
  }
  return null
}

export function isPhone(value: string) {
  const compact = value.replace(/[\s()-]/g, '')
  return /^(?:\+972|0)(?:[2-9]\d{7,8}|5\d{8})$/.test(compact)
}

const QUESTIONNAIRE_FLOW: Record<QuestionnaireStatus, QuestionnaireStatus[]> = {
  draft: ['sent'],
  sent: ['in_progress'],
  in_progress: ['received'],
  received: ['needs_completion'],
  needs_completion: ['in_progress', 'received'],
}

export function nextQuestionnaireStatus(current: QuestionnaireStatus, next: QuestionnaireStatus) {
  return QUESTIONNAIRE_FLOW[current].includes(next) ? next : null
}

export function conditionTargetsMissing(condition: FieldCondition | null, knownFieldIds: Set<string>, knownPackageIds: Set<string>) {
  if (!condition) return false
  if (condition.source === 'answer') return !condition.fieldId || !knownFieldIds.has(condition.fieldId)
  if (condition.source === 'package') return !condition.equals || !knownPackageIds.has(condition.equals)
  return !condition.equals.trim()
}
