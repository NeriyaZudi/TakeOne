// Runs the lead classifier against labelled sample messages on the live model.
// Use it before and after prompt changes. Credentials come from ADC; set
// IMPERSONATE_SERVICE_ACCOUNT to call Vertex AI as the Functions runtime account.
import { GoogleGenAI } from '@google/genai'
import { GoogleAuth, Impersonated } from 'google-auth-library'
import { createGeminiClassifier } from '../src/ai/classifyLead.js'

const SAMPLES = [
  { lead: true, text: 'היי, ראינו עבודות שלך נשמח לפרטים' },
  { lead: true, text: 'היי אלוף ראינו את העבודות שלך ואנחנו רוצים לבדוק אם אתה פנוי, מתי אפשר להתקשר?' },
  { lead: true, text: 'כמה עולה צילום בר מצווה?' },
  { lead: true, text: 'Hi, are you available for a corporate event in March?' },
  { lead: true, text: 'שלום, קיבלתי את המספר שלך מחברה, אתה מצלם גם בריתות?' },
  { lead: true, text: 'מה המחיר?' },
  { lead: true, text: 'היי, באיזה שעה אתה מגיע מחר לחתונה? רק לוודא' },
  { lead: false, text: 'היי, שליח יגיע אליך מחר בין 10 ל-14' },
  { lead: false, text: 'קוד האימות שלך הוא 482913. אין למסור קוד זה לאף אחד.' },
  { lead: false, text: 'Your verification code is 771204' },
  { lead: false, text: 'החבילה שלך במסלול מספר IL123456789 נמסרה לנקודת האיסוף' },
  { lead: false, text: 'בנק הפועלים: בוצע חיוב בכרטיס המסתיים ב-1234 בסך 250 ש"ח' },
  { lead: false, text: 'אמא, תקנה חלב בדרך הביתה' },
  { lead: false, text: 'היי, אני צלם מגנטים לאירועים, אשמח לשיתוף פעולה ולהציע לך עמלה על כל אירוע' },
  { lead: false, text: 'שלום, אני צלם עם 3 שנות ניסיון ומחפש עבודה כצלם שני' },
  { lead: false, text: 'הרווחתי 5000 ש"ח בשבוע עם השקעה בקריפטו! לחץ כאן לפרטים' },
  { lead: false, text: 'סליחה, טעות במספר' },
  { lead: false, text: 'תזכורת: התור שלך לרופא שיניים מחר ב-09:00. להשיב 1 לאישור' },
]

const project = process.env.GOOGLE_CLOUD_PROJECT || 'takeone-1a3ae'
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash'
const location = process.env.VERTEX_AI_LOCATION || 'global'

let googleAuthOptions
if (process.env.IMPERSONATE_SERVICE_ACCOUNT) {
  const sourceClient = await new GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  }).getClient()
  const authClient = new Impersonated({
    sourceClient,
    targetPrincipal: process.env.IMPERSONATE_SERVICE_ACCOUNT,
    targetScopes: ['https://www.googleapis.com/auth/cloud-platform'],
    lifetime: 600,
  })
  googleAuthOptions = { authClient }
}

const ai = new GoogleGenAI({ vertexai: true, project, location, googleAuthOptions })
const classify = createGeminiClassifier({ ai, model })

const CONCURRENCY = 4
const results = []
for (let start = 0; start < SAMPLES.length; start += CONCURRENCY) {
  results.push(...await Promise.all(
    SAMPLES.slice(start, start + CONCURRENCY).map(async (sample) => {
      try {
        const result = await classify({ messages: [{ text: sample.text, receivedAt: new Date() }] })
        return { ...sample, result }
      } catch (error) {
        return { ...sample, error: error.message.slice(0, 120) }
      }
    }),
  ))
}

let correct = 0
for (const { lead, text, result, error } of results) {
  const ok = !error && result.isLead === lead
  if (ok) correct += 1
  const verdict = error ? `ERROR ${error}` : `isLead=${result.isLead} intent=${result.intent ?? '-'} conf=${result.confidence}`
  console.log(`${ok ? 'PASS' : 'FAIL'}  expected ${lead ? 'lead    ' : 'not lead'}  ${verdict}  | ${text}`)
}
console.log(`\n${correct}/${results.length} correct with ${model} on ${location}`)
process.exitCode = correct === results.length ? 0 : 1
