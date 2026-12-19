import { Plus } from 'lucide-react'
import { ADDON_CALC_METHODS } from '../../../lib/projectTemplates/constants'
import { blankAddon } from '../../../lib/projectTemplates/defaults'
import { useTemplateWizard } from '../wizardState'
import { EmptyHint, Field, GhostButton, PrimaryButton, Section, SelectInput, TextArea, TextInput, Toggle } from '../ui'
import { numberOrNull } from '../formValues'

export default function AddonEditor() {
  const { template, update, readOnly } = useTemplateWizard()
  const packages = template.services.flatMap((service) =>
    service.packages.map((pkg) => ({ ...pkg, serviceName: service.name })),
  )

  return (
    <Section
      title="תוספות ושדרוגים"
      hint="אפשר להגביל תוספת לחבילות מסוימות ולקשר אותה לסעיף בחוזה."
      action={
        <PrimaryButton
          disabled={readOnly || template.services.length === 0}
          onClick={() =>
            update((draft) => {
              draft.addons.push(blankAddon(draft.services[0].id))
              return draft
            })
          }
        >
          <Plus className="h-4 w-4" />
          תוספת
        </PrimaryButton>
      }
    >
      {template.addons.length === 0 ? (
        <EmptyHint>אין תוספות. אפשר להמשיך גם בלי.</EmptyHint>
      ) : (
        <div className="space-y-3">
          {template.addons.map((addon, index) => (
            <article key={addon.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="שם">
                  <TextInput
                    value={addon.name}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.addons[index].name = event.target.value
                        return draft
                      })
                    }
                  />
                </Field>
                <Field label="שירות">
                  <SelectInput
                    value={addon.serviceId}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.addons[index].serviceId = event.target.value
                        draft.addons[index].availablePackageIds = []
                        return draft
                      })
                    }
                  >
                    {template.services.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name || 'שירות ללא שם'}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="מחיר">
                  <TextInput
                    dir="ltr"
                    inputMode="decimal"
                    value={addon.price ?? ''}
                    disabled={readOnly || addon.calcMethod === 'requires_photographer_approval'}
                    onChange={(event) =>
                      update((draft) => {
                        draft.addons[index].price = numberOrNull(event.target.value)
                        return draft
                      })
                    }
                  />
                </Field>
                <Field label="שיטת חישוב">
                  <SelectInput
                    value={addon.calcMethod}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.addons[index].calcMethod = event.target.value
                        return draft
                      })
                    }
                  >
                    {ADDON_CALC_METHODS.map((method) => (
                      <option key={method.id} value={method.id}>
                        {method.label}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
              </div>
              <Field label="תיאור">
                <TextArea
                  value={addon.description}
                  disabled={readOnly}
                  onChange={(event) =>
                    update((draft) => {
                      draft.addons[index].description = event.target.value
                      return draft
                    })
                  }
                />
              </Field>
              <fieldset>
                <legend className="text-sm font-medium text-slate-700">זמינות לפי חבילה</legend>
                <p className="mt-1 text-xs text-slate-500">בלי בחירה, התוספת זמינה בכל חבילות השירות.</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {packages
                    .filter((pkg) => template.services.find((service) => service.id === addon.serviceId)?.packages.some((item) => item.id === pkg.id))
                    .map((pkg) => (
                      <Toggle
                        key={pkg.id}
                        disabled={readOnly}
                        checked={addon.availablePackageIds.includes(pkg.id)}
                        label={pkg.name || 'חבילה ללא שם'}
                        onChange={(checked) =>
                          update((draft) => {
                            const current = draft.addons[index]
                            current.availablePackageIds = checked
                              ? [...current.availablePackageIds, pkg.id]
                              : current.availablePackageIds.filter((id) => id !== pkg.id)
                            return draft
                          })
                        }
                      />
                    ))}
                </div>
              </fieldset>
              <Toggle
                disabled={readOnly}
                checked={addon.changesCrewScope}
                label="התוספת משנה את היקף הצוות או העבודה"
                onChange={(checked) =>
                  update((draft) => {
                    draft.addons[index].changesCrewScope = checked
                    return draft
                  })
                }
              />
              <Field label="סעיף בחוזה">
                <SelectInput
                  value={addon.contractClauseId || ''}
                  disabled={readOnly}
                  onChange={(event) =>
                    update((draft) => {
                      draft.addons[index].contractClauseId = event.target.value || null
                      return draft
                    })
                  }
                >
                  <option value="">ללא סעיף מותנה</option>
                  {template.contract.blocks.map((block) => (
                    <option key={block.id} value={block.id}>
                      {block.title || 'סעיף ללא כותרת'}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <GhostButton
                disabled={readOnly}
                onClick={() =>
                  update((draft) => {
                    draft.addons.splice(index, 1)
                    return draft
                  })
                }
              >
                מחיקת תוספת
              </GhostButton>
            </article>
          ))}
        </div>
      )}
    </Section>
  )
}
