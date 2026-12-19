import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { WIZARD_STEPS } from '../lib/projectTemplates/constants'
import { TemplateWizardProvider, useTemplateWizard } from '../components/projectTemplates/wizardState'
import StepBasics from '../components/projectTemplates/steps/StepBasics'
import StepOffer from '../components/projectTemplates/steps/StepOffer'
import StepPayments from '../components/projectTemplates/steps/StepPayments'
import StepContract from '../components/projectTemplates/steps/StepContract'
import StepPrep from '../components/projectTemplates/steps/StepPrep'
import StepReview from '../components/projectTemplates/steps/StepReview'
import { GhostButton, ModuleFrame, StatusBadge } from '../components/projectTemplates/ui'

const SAVE_LABEL = {
  idle: 'שינויים ממתינים לשמירה',
  saving: 'שומר...',
  saved: 'נשמר',
  error: 'השמירה נכשלה',
}

function WizardBody() {
  const { template, step, loading, error, saveState, readOnly, goToStep } = useTemplateWizard()

  if (loading) {
    return (
      <ModuleFrame>
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </ModuleFrame>
    )
  }

  if (error || !template) {
    return (
      <ModuleFrame>
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error || 'התבנית לא נמצאה'}</p>
        <Link to="/project-templates" className="text-sm font-medium text-indigo-700">חזרה לרשימה</Link>
      </ModuleFrame>
    )
  }

  return (
    <ModuleFrame>
      <div className="sticky top-0 z-10 -mx-1 space-y-3 bg-slate-50/95 px-1 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link to="/project-templates" className="text-sm text-indigo-700">סוגי הפרויקטים שלי</Link>
            <div className="mt-1 flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{template.name || 'תבנית חדשה'}</h1>
              <StatusBadge status={template.status} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly && <p className="text-xs text-slate-500" aria-live="polite">{SAVE_LABEL[saveState]}</p>}
            {readOnly ? (
              <Link to={`/project-templates/${template.id}`} className="text-sm font-medium text-indigo-700">עריכה</Link>
            ) : (
              <Link to={`/project-templates/${template.id}?mode=view`} className="text-sm font-medium text-indigo-700">צפייה</Link>
            )}
          </div>
        </div>
        {template.status === 'active' && !readOnly && (
          <p className="text-xs text-slate-500">עדכון התבנית חל רק על הצעות ואירועים שייווצרו מעכשיו.</p>
        )}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {WIZARD_STEPS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              aria-current={step === index ? 'step' : undefined}
              onClick={() => goToStep(index)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${
                step === index ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>
      </div>

      <fieldset disabled={readOnly} className="min-w-0">
        {step === 0 && <StepBasics />}
        {step === 1 && <StepOffer />}
        {step === 2 && <StepPayments />}
        {step === 3 && <StepContract />}
        {step === 4 && <StepPrep />}
        {step === 5 && <StepReview />}
      </fieldset>

      <div className="flex items-center justify-between gap-3">
        <GhostButton disabled={step === 0} onClick={() => goToStep(step - 1)}>
          <ChevronRight className="h-4 w-4" />
          הקודם
        </GhostButton>
        <GhostButton disabled={step === WIZARD_STEPS.length - 1} onClick={() => goToStep(step + 1)}>
          הבא
          <ChevronLeft className="h-4 w-4" />
        </GhostButton>
      </div>
    </ModuleFrame>
  )
}

export default function ProjectTemplateWizard() {
  const { templateId } = useParams()
  const [params] = useSearchParams()
  const { activeStudioId } = useAuth()
  const readOnly = params.get('mode') === 'view'

  return (
    <TemplateWizardProvider studioId={activeStudioId} templateId={templateId} readOnly={readOnly}>
      <WizardBody />
    </TemplateWizardProvider>
  )
}
