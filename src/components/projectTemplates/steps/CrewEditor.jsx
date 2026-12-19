import { Plus } from 'lucide-react'
import { CREW_SOURCES } from '../../../lib/projectTemplates/constants'
import { blankCrew } from '../../../lib/projectTemplates/defaults'
import { useTemplateWizard } from '../wizardState'
import { EmptyHint, Field, GhostButton, PrimaryButton, Section, SelectInput, TextInput, Toggle } from '../ui'

function moveWithinRole(crew, id, direction) {
  const index = crew.findIndex((member) => member.id === id)
  if (index < 0) return crew
  const role = crew[index].role.trim()
  const same = crew.map((member, memberIndex) => ({ member, memberIndex })).filter((item) => item.member.role.trim() === role)
  const position = same.findIndex((item) => item.member.id === id)
  const swap = position + direction
  if (swap < 0 || swap >= same.length) return crew
  const next = [...crew]
  const from = same[position].memberIndex
  const to = same[swap].memberIndex
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

export default function CrewEditor() {
  const { template, update, readOnly } = useTemplateWizard()
  const packages = template.services.flatMap((service) =>
    service.packages.map((pkg) => ({ id: pkg.id, label: `${service.name || 'שירות'} · ${pkg.name || 'חבילה'}` })),
  )

  async function pickContact(index) {
    if (!navigator.contacts?.select) return
    try {
      const [contact] = await navigator.contacts.select(['name', 'tel'], { multiple: false })
      if (!contact) return
      update((draft) => {
        draft.crew[index].name = contact.name?.[0] || draft.crew[index].name
        draft.crew[index].phone = contact.tel?.[0] || draft.crew[index].phone
        return draft
      })
    } catch {
      // The picker can be dismissed. Manual fields stay available.
    }
  }

  return (
    <div className="space-y-4">
      <Section
        title="צוות לפי תפקיד"
        hint="כמה מועמדים לאותו תפקיד מסודרים לפי עדיפות. אם הראשון לא זמין, עוברים לבא."
        action={
          <PrimaryButton
            disabled={readOnly}
            onClick={() =>
              update((draft) => {
                draft.crew.push(blankCrew())
                return draft
              })
            }
          >
            <Plus className="h-4 w-4" />
            איש צוות
          </PrimaryButton>
        }
      >
        {template.crew.length === 0 ? (
          <EmptyHint>לא שובץ צוות. אפשר להשלים את זה אחר כך.</EmptyHint>
        ) : (
          <div className="space-y-3">
            {template.crew.map((member, index) => (
              <article key={member.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="תפקיד">
                    <TextInput
                      value={member.role}
                      disabled={readOnly}
                      placeholder="צלם סטילס ראשי"
                      onChange={(event) =>
                        update((draft) => {
                          draft.crew[index].role = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                  <Field label="מקור">
                    <SelectInput
                      value={member.source}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.crew[index].source = event.target.value
                          return draft
                        })
                      }
                    >
                      {CREW_SOURCES.map((source) => (
                        <option key={source.id} value={source.id}>{source.label}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field label="שם">
                    <TextInput
                      value={member.name}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.crew[index].name = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                  <Field label="טלפון">
                    <TextInput
                      dir="ltr"
                      value={member.phone}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.crew[index].phone = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                </div>
                {member.source === 'partner' && (
                  <Field label="מזהה הפרופיל המחובר" hint="אם הפרופיל עדיין לא מחובר, השם והטלפון מספיקים לטיוטה.">
                    <TextInput
                      dir="ltr"
                      value={member.partnerUid}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.crew[index].partnerUid = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                )}
                {member.source === 'phone_contact' && (
                  <GhostButton disabled={readOnly} onClick={() => pickContact(index)}>
                    בחירה מאנשי הקשר
                  </GhostButton>
                )}
                <fieldset>
                  <legend className="text-sm font-medium text-slate-700">שיוך לחבילות</legend>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {packages.map((pkg) => (
                      <Toggle
                        key={pkg.id}
                        disabled={readOnly}
                        checked={member.packageIds.includes(pkg.id)}
                        label={pkg.label}
                        onChange={(checked) =>
                          update((draft) => {
                            const current = draft.crew[index]
                            current.packageIds = checked
                              ? [...current.packageIds, pkg.id]
                              : current.packageIds.filter((id) => id !== pkg.id)
                            return draft
                          })
                        }
                      />
                    ))}
                  </div>
                </fieldset>
                {template.addons.length > 0 && (
                  <fieldset>
                    <legend className="text-sm font-medium text-slate-700">שיוך לתוספות</legend>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {template.addons.map((addon) => (
                        <Toggle
                          key={addon.id}
                          disabled={readOnly}
                          checked={member.addonIds.includes(addon.id)}
                          label={addon.name || 'תוספת ללא שם'}
                          onChange={(checked) =>
                            update((draft) => {
                              const current = draft.crew[index]
                              current.addonIds = checked
                                ? [...current.addonIds, addon.id]
                                : current.addonIds.filter((id) => id !== addon.id)
                              return draft
                            })
                          }
                        />
                      ))}
                    </div>
                  </fieldset>
                )}
                <div className="flex flex-wrap gap-2">
                  <GhostButton
                    disabled={readOnly}
                    onClick={() =>
                      update((draft) => {
                        draft.crew = moveWithinRole(draft.crew, member.id, -1)
                        return draft
                      })
                    }
                  >
                    עדיפות גבוהה יותר
                  </GhostButton>
                  <GhostButton
                    disabled={readOnly}
                    onClick={() =>
                      update((draft) => {
                        draft.crew = moveWithinRole(draft.crew, member.id, 1)
                        return draft
                      })
                    }
                  >
                    עדיפות נמוכה יותר
                  </GhostButton>
                  <GhostButton
                    disabled={readOnly}
                    onClick={() =>
                      update((draft) => {
                        draft.crew.splice(index, 1)
                        return draft
                      })
                    }
                  >
                    הסרה
                  </GhostButton>
                </div>
              </article>
            ))}
          </div>
        )}
      </Section>

      <Section title="סיכום צוות לפי חבילה">
        {packages.length === 0 ? (
          <EmptyHint>אין חבילות להצגת שיבוץ.</EmptyHint>
        ) : (
          <ul className="space-y-3">
            {packages.map((pkg) => {
              const assigned = template.crew
                .filter((member) => member.packageIds.includes(pkg.id))
                .sort((left, right) => left.priority - right.priority)
              return (
                <li key={pkg.id} className="rounded-xl bg-slate-50 p-3">
                  <p className="text-sm font-medium text-slate-800">{pkg.label}</p>
                  {assigned.length === 0 ? (
                    <p className="mt-1 text-sm text-slate-500">אין צוות משובץ</p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-sm text-slate-600">
                      {assigned.map((member) => (
                        <li key={member.id}>
                          {member.role || 'תפקיד'}: {member.name || 'ללא שם'} · עדיפות {member.priority}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Section>
    </div>
  )
}
