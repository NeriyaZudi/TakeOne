import { Plus, Trash2 } from 'lucide-react'
import { blankService } from '../../../lib/projectTemplates/defaults'
import { useTemplateWizard } from '../wizardState'
import { EmptyHint, Field, GhostButton, PrimaryButton, Section, TextInput } from '../ui'

export default function StepBasics() {
  const { template, update, readOnly } = useTemplateWizard()

  function addService() {
    update((draft) => {
      draft.services.push(blankService())
      return draft
    })
  }

  return (
    <div className="space-y-4">
      <Section title="פרטי התבנית" hint="השם יופיע ברשימה ובבחירה בעת יצירת הצעה.">
        <Field label="שם התבנית" hint="לדוגמה: חתונה, בר מצווה, צילומי זוגיות">
          <TextInput
            value={template.name}
            disabled={readOnly}
            onChange={(event) =>
              update((draft) => {
                draft.name = event.target.value
                return draft
              })
            }
            placeholder="חתונה"
          />
        </Field>
      </Section>

      <Section
        title="שירותים"
        hint="כל שירות יכול להחזיק חבילות בסיס ותוספות בשלב הבא."
        action={
          <PrimaryButton onClick={addService} disabled={readOnly}>
            <Plus className="h-4 w-4" />
            הוספת שירות
          </PrimaryButton>
        }
      >
        {template.services.length === 0 ? (
          <EmptyHint>עדיין אין שירותים. הוסיפו סטילס, וידאו או כל שירות אחר.</EmptyHint>
        ) : (
          <ul className="space-y-3">
            {template.services.map((service, index) => (
              <li key={service.id} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field label={`שירות ${index + 1}`}>
                    <TextInput
                      value={service.name}
                      disabled={readOnly}
                      placeholder="סטילס"
                      onChange={(event) =>
                        update((draft) => {
                          draft.services[index].name = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                </div>
                <GhostButton
                  aria-label="מחיקת שירות"
                  disabled={readOnly}
                  onClick={() =>
                    update((draft) => {
                      const removed = draft.services[index]
                      const packageIds = new Set(removed.packages.map((pkg) => pkg.id))
                      draft.services.splice(index, 1)
                      draft.addons = draft.addons.filter((addon) => addon.serviceId !== removed.id)
                      draft.crew = draft.crew.map((member) => ({
                        ...member,
                        serviceIds: member.serviceIds.filter((id) => id !== removed.id),
                        packageIds: member.packageIds.filter((id) => !packageIds.has(id)),
                      }))
                      return draft
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </GhostButton>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
