import { useState } from 'react'
import { formatIls } from '../../../lib/projectTemplates/money'
import { describeSchedule } from '../../../lib/projectTemplates/payments'
import { useTemplateWizard } from '../wizardState'
import { GhostButton, PrimaryButton, Section } from '../ui'

export default function StepReview() {
  const { template, issues, readOnly, flush, saveWith, goToStep } = useTemplateWizard()
  const [message, setMessage] = useState('')
  const blocks = issues.filter((issue) => issue.level === 'block')
  const warnings = issues.filter((issue) => issue.level === 'warn')
  const packages = template.services.flatMap((service) => service.packages)

  async function saveDraft() {
    await flush()
    setMessage('הטיוטה נשמרה. אפשר לחזור אליה בכל שלב.')
  }

  async function activate() {
    if (blocks.length) {
      setMessage('יש להשלים את הפריטים החסרים לפני ההפעלה.')
      return
    }
    const saved = await saveWith((draft) => {
      draft.status = 'active'
      return draft
    })
    if (saved) setMessage('התבנית פעילה. הצעות ואירועים חדשים יקבלו עותק של הגרסה הזו.')
    else setMessage('ההפעלה לא נשמרה. נסו שוב.')
  }

  return (
    <div className="space-y-4">
      {template.status === 'active' && (
        <p className="rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
          שינויים בתבנית פעילה חלים רק על הצעות ואירועים חדשים. מסמכים שכבר נשלחו נשארים על העותק שלהם.
        </p>
      )}

      <Section title="מה חסר לפני שליחה ללקוח">
        {blocks.length === 0 && warnings.length === 0 ? (
          <p className="text-sm text-emerald-700">התבנית מוכנה להפעלה.</p>
        ) : (
          <div className="space-y-3">
            {blocks.length > 0 && (
              <ul className="space-y-1 text-sm text-red-700">
                {blocks.map((issue) => (
                  <li key={issue.message}>
                    <button type="button" className="text-start underline" onClick={() => goToStep(issue.step)}>
                      {issue.message}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {warnings.length > 0 && (
              <ul className="space-y-1 text-sm text-amber-800">
                {warnings.map((issue) => (
                  <li key={issue.message}>{issue.message}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Section>

      <Section title="סיכום">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">שם</dt>
            <dd className="font-medium text-slate-900">{template.name || 'ללא שם'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">שירותים</dt>
            <dd className="font-medium text-slate-900">
              {template.services.map((service) => service.name || 'ללא שם').join(' · ') || 'אין'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">חבילות</dt>
            <dd className="font-medium text-slate-900">
              {packages.map((pkg) => `${pkg.name || 'חבילה'} ${formatIls(pkg.price)}`).join(' · ') || 'אין'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">תוספות</dt>
            <dd className="font-medium text-slate-900">{template.addons.length}</dd>
          </div>
          <div>
            <dt className="text-slate-500">כללי תמחור</dt>
            <dd className="font-medium text-slate-900">{template.advancedRules.length}</dd>
          </div>
          <div>
            <dt className="text-slate-500">צוות</dt>
            <dd className="font-medium text-slate-900">{template.crew.length}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-slate-500">לוח תשלומים</dt>
            <dd className="font-medium text-slate-900">{describeSchedule(template.installments) || 'לא הוגדר'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">סעיפי חוזה</dt>
            <dd className="font-medium text-slate-900">{template.contract.blocks.length}</dd>
          </div>
          <div>
            <dt className="text-slate-500">שאלון</dt>
            <dd className="font-medium text-slate-900">
              {template.questionnaire.sections.length} מקטעים
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">משימות</dt>
            <dd className="font-medium text-slate-900">{template.tasks.length}</dd>
          </div>
        </dl>
      </Section>

      {!readOnly && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <GhostButton onClick={saveDraft}>שמירת טיוטה</GhostButton>
          <PrimaryButton onClick={activate} disabled={blocks.length > 0}>
            הפעלת התבנית
          </PrimaryButton>
        </div>
      )}
      {message && <p className="text-sm text-slate-600">{message}</p>}
    </div>
  )
}
