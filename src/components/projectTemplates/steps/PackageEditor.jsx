import { Plus, Trash2 } from 'lucide-react'
import { PACKAGE_ROW_PRESETS } from '../../../lib/projectTemplates/constants'
import { blankPackage } from '../../../lib/projectTemplates/defaults'
import { createId } from '../../../lib/projectTemplates/ids'
import { useTemplateWizard } from '../wizardState'
import { EmptyHint, Field, GhostButton, PrimaryButton, Section, SelectInput, TextInput, Toggle } from '../ui'
import { numberOrNull } from '../formValues'

export default function PackageEditor() {
  const { template, update, readOnly, goToStep } = useTemplateWizard()

  if (template.services.length === 0) {
    return (
      <Section title="חבילות">
        <EmptyHint>קודם מוסיפים שירות בשלב הפרטים.</EmptyHint>
        <div className="mt-3">
          <GhostButton onClick={() => goToStep(0)}>חזרה לפרטים</GhostButton>
        </div>
      </Section>
    )
  }

  return (
    <div className="space-y-4">
      {template.services.map((service, serviceIndex) => (
        <Section
          key={service.id}
          title={service.name || 'שירות ללא שם'}
          hint="שם, מחיר, מע״מ ושירותים כלולים נדרשים לפני הפעלה."
          action={
            <PrimaryButton
              disabled={readOnly}
              onClick={() =>
                update((draft) => {
                  draft.services[serviceIndex].packages.push(blankPackage(service.id))
                  return draft
                })
              }
            >
              <Plus className="h-4 w-4" />
              חבילה
            </PrimaryButton>
          }
        >
          {service.packages.length === 0 ? (
            <EmptyHint>אין חבילות בשירות הזה.</EmptyHint>
          ) : (
            <div className="space-y-4">
              {service.packages.map((pkg, packageIndex) => (
                <article key={pkg.id} className="rounded-xl border border-slate-200 p-3 sm:p-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="שם החבילה">
                      <TextInput
                        value={pkg.name}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.services[serviceIndex].packages[packageIndex].name = event.target.value
                            return draft
                          })
                        }
                      />
                    </Field>
                    <Field label="מחיר">
                      <TextInput
                        dir="ltr"
                        inputMode="decimal"
                        value={pkg.price ?? ''}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.services[serviceIndex].packages[packageIndex].price = numberOrNull(event.target.value)
                            return draft
                          })
                        }
                      />
                    </Field>
                    <Field label="הצגת מע״מ">
                      <SelectInput
                        value={pkg.vatMode}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.services[serviceIndex].packages[packageIndex].vatMode = event.target.value
                            return draft
                          })
                        }
                      >
                        <option value="inclusive">כולל מע״מ</option>
                        <option value="exclusive">לא כולל מע״מ</option>
                      </SelectInput>
                    </Field>
                  </div>

                  <fieldset className="mt-3">
                    <legend className="text-sm font-medium text-slate-700">שירותים כלולים</legend>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {template.services.map((option) => (
                        <Toggle
                          key={option.id}
                          disabled={readOnly}
                          checked={pkg.includedServiceIds.includes(option.id)}
                          label={option.name || 'שירות ללא שם'}
                          onChange={(checked) =>
                            update((draft) => {
                              const current = draft.services[serviceIndex].packages[packageIndex]
                              current.includedServiceIds = checked
                                ? [...new Set([...current.includedServiceIds, option.id])]
                                : current.includedServiceIds.filter((id) => id !== option.id)
                              return draft
                            })
                          }
                        />
                      ))}
                    </div>
                  </fieldset>

                  <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-slate-700">שורות תיאור</p>
                      <GhostButton
                        disabled={readOnly}
                        onClick={() =>
                          update((draft) => {
                            draft.services[serviceIndex].packages[packageIndex].rows.push({
                              id: createId('row'),
                              preset: 'client_description',
                              customLabel: '',
                              value: '',
                            })
                            return draft
                          })
                        }
                      >
                        <Plus className="h-4 w-4" />
                        הוספת שורה
                      </GhostButton>
                    </div>
                    {pkg.rows.map((row, rowIndex) => (
                      <div key={row.id} className="grid gap-2 sm:grid-cols-[11rem_1fr_auto]">
                        <SelectInput
                          value={row.preset}
                          disabled={readOnly}
                          onChange={(event) =>
                            update((draft) => {
                              draft.services[serviceIndex].packages[packageIndex].rows[rowIndex].preset = event.target.value
                              return draft
                            })
                          }
                        >
                          {PACKAGE_ROW_PRESETS.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                              {preset.label}
                            </option>
                          ))}
                        </SelectInput>
                        <div className="space-y-2">
                          {row.preset === 'custom' && (
                            <TextInput
                              value={row.customLabel}
                              disabled={readOnly}
                              placeholder="כותרת השורה"
                              onChange={(event) =>
                                update((draft) => {
                                  draft.services[serviceIndex].packages[packageIndex].rows[rowIndex].customLabel =
                                    event.target.value
                                  return draft
                                })
                              }
                            />
                          )}
                          <TextInput
                            value={row.value}
                            disabled={readOnly}
                            placeholder="תוכן השורה"
                            onChange={(event) =>
                              update((draft) => {
                                draft.services[serviceIndex].packages[packageIndex].rows[rowIndex].value = event.target.value
                                return draft
                              })
                            }
                          />
                        </div>
                        <GhostButton
                          aria-label="מחיקת שורה"
                          disabled={readOnly}
                          onClick={() =>
                            update((draft) => {
                              draft.services[serviceIndex].packages[packageIndex].rows.splice(rowIndex, 1)
                              return draft
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </GhostButton>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3">
                    <GhostButton
                      disabled={readOnly}
                      onClick={() =>
                        update((draft) => {
                          draft.services[serviceIndex].packages.splice(packageIndex, 1)
                          return draft
                        })
                      }
                    >
                      מחיקת חבילה
                    </GhostButton>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Section>
      ))}
    </div>
  )
}
