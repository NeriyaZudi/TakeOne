export const LOCKED_WRAPPER_VERSION = '2026-01'
export const AUTOSAVE_MS = 700
export const ID_REQUIRED_ABOVE_ILS = 5000

export const PACKAGE_ROW_PRESETS = [
  { id: 'client_description', label: 'תיאור ללקוח' },
  { id: 'hours_scope', label: 'היקף שעות / טווח צילום' },
  { id: 'crew', label: 'אנשי צוות' },
  { id: 'deliverables', label: 'תוצרים וכמויות' },
  { id: 'delivery_times', label: 'זמני אספקה' },
  { id: 'special_terms', label: 'תנאים מיוחדים' },
  { id: 'custom', label: 'טקסט חופשי' },
] as const

export const ADDON_CALC_METHODS = [
  { id: 'fixed', label: 'סכום קבוע' },
  { id: 'per_hour', label: 'לפי שעה' },
  { id: 'per_unit', label: 'לפי יחידה' },
  { id: 'requires_photographer_approval', label: 'דורש אישור צלם' },
] as const

export const PRICING_VARIABLES = [
  { id: 'distance_km', label: 'מרחק (ק״מ)' },
  { id: 'guest_count', label: 'מספר אורחים' },
  { id: 'days_until_event', label: 'ימים עד האירוע' },
  { id: 'shooting_hours', label: 'שעות צילום' },
] as const

export const PRICING_OPERATORS = [
  { id: '>', label: 'גדול מ' },
  { id: '<', label: 'קטן מ' },
  { id: '=', label: 'שווה ל' },
] as const

export const PRICING_EFFECTS = [
  { id: 'add_fixed', label: 'הוספת סכום קבוע' },
  { id: 'add_per_unit', label: 'הוספה לפי יחידה' },
  { id: 'add_percent', label: 'הוספת אחוז' },
  { id: 'override_minimum', label: 'מחיר מינימום' },
] as const

export const SMART_UNITS = [
  { id: 'fixed', label: 'סכום קבוע' },
  { id: 'per_km', label: 'לכל ק״מ' },
  { id: 'per_hour', label: 'לכל שעה' },
  { id: 'per_guest', label: 'לכל אורח' },
] as const

export const MILESTONES = [
  { id: 'on_contract_approval', label: 'באישור החוזה' },
  { id: 'days_before_event', label: 'ימים לפני האירוע' },
  { id: 'on_event_day', label: 'ביום האירוע' },
  { id: 'on_deliverable_approval', label: 'באישור מסירת התוצרים' },
] as const

export const PAYEE_ROLES = [
  { id: 'photographer', label: 'צלם' },
  { id: 'editor', label: 'עורך' },
  { id: 'vendor', label: 'ספק' },
] as const

export const CREW_SOURCES = [
  { id: 'partner', label: 'פרופיל מחובר' },
  { id: 'phone_contact', label: 'איש קשר בטלפון' },
  { id: 'manual', label: 'הזנה ידנית' },
] as const

export const FIELD_TYPES = [
  { id: 'short_text', label: 'טקסט קצר' },
  { id: 'long_text', label: 'טקסט ארוך' },
  { id: 'number', label: 'מספר' },
  { id: 'email', label: 'אימייל' },
  { id: 'phone', label: 'טלפון' },
  { id: 'date', label: 'תאריך' },
  { id: 'time', label: 'שעה' },
  { id: 'single_choice', label: 'בחירה יחידה' },
  { id: 'multi_choice', label: 'בחירה מרובה' },
  { id: 'yes_no', label: 'כן / לא' },
  { id: 'location', label: 'מיקום' },
  { id: 'repeater', label: 'רשימה חוזרת' },
  { id: 'instruction', label: 'הנחיה (ללא מענה)' },
] as const

export const TASK_STAGES = [
  { id: 'pre_questionnaire', label: 'לפני השאלון' },
  { id: 'answer_review', label: 'בדיקת תשובות' },
  { id: 'pre_event', label: 'לפני האירוע' },
] as const

export const CONTRACT_VARIABLES = [
  { id: 'client_name', label: 'שם הלקוח', token: '{{client_name}}' },
  { id: 'event_date', label: 'תאריך האירוע', token: '{{event_date}}' },
  { id: 'package_name', label: 'שם החבילה', token: '{{package_name}}' },
  { id: 'package_price', label: 'מחיר החבילה', token: '{{package_price}}' },
  { id: 'payment_schedule', label: 'לוח תשלומים', token: '{{payment_schedule}}' },
  { id: 'studio_name', label: 'שם הסטודיו', token: '{{studio_name}}' },
] as const

export const WIZARD_STEPS = [
  { id: 'basics', title: 'פרטים', hint: 'שם ושירותים' },
  { id: 'offer', title: 'הצעה', hint: 'חבילות, מחיר וצוות' },
  { id: 'payments', title: 'תשלומים', hint: 'לוח גבייה' },
  { id: 'contract', title: 'חוזה', hint: 'סעיפים חכמים' },
  { id: 'prep', title: 'הכנה', hint: 'שאלון ומשימות' },
  { id: 'review', title: 'סיכום', hint: 'בדיקה והפעלה' },
] as const

export const STATUS_LABELS = {
  draft: 'טיוטה',
  active: 'פעיל',
  disabled: 'מושבת',
} as const

export const INSTALLMENT_STATUS_LABELS = {
  pending: 'ממתין',
  submitted_awaiting_approval: 'דווח, ממתין לאישור',
  approved_no_invoice: 'אושר ללא חשבונית',
  approved_invoiced: 'אושר והופקה חשבונית',
} as const

export const QUESTIONNAIRE_STATUS_LABELS = {
  draft: 'טיוטה',
  sent: 'נשלח',
  in_progress: 'בתהליך',
  received: 'התקבל',
  needs_completion: 'דורש השלמה',
} as const

export const LEGAL_DISCLAIMER =
  'TakeOne מספקת מבנה לחוזה בלבד. אין כאן ייעוץ משפטי, והפלטפורמה אינה צד לחוזה ואינה אחראית לתוכן, לתוקף או להתאמה של המסמך לעסק או לאירוע.'
