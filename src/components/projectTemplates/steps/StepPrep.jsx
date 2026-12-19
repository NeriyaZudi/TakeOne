import { useState } from 'react'
import { Plus } from 'lucide-react'
import { FIELD_TYPES, TASK_STAGES } from '../../../lib/projectTemplates/constants'
import { createId } from '../../../lib/projectTemplates/ids'
import { blankField, blankSection, questionnairePresets, recommendedTasks } from '../../../lib/projectTemplates/questionnaire'
import LocationInput from '../LocationInput'
import { useTemplateWizard } from '../wizardState'
import {
  EmptyHint,
  Field,
  GhostButton,
  PrimaryButton,
  Section,
  SelectInput,
  TextArea,
  TextInput,
  Toggle,
} from '../ui'
import { numberOrNull } from '../formValues'

export default function StepPrep() {
  const { template, update, readOnly } = useTemplateWizard()
  const [tab, setTab] = useState('form')
  const [previewLocation, setPreviewLocation] = useState({ address: '', lat: null, lng: null })
  const packages = template.services.flatMap((service) => service.packages)
  const fields = template.questionnaire.sections.flatMap((section) => section.fields)

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <GhostButton className={tab === 'form' ? 'border-indigo-300 bg-indigo-50' : ''} onClick={() => setTab('form')}>
          שאלון ללקוח
        </GhostButton>
        <GhostButton className={tab === 'tasks' ? 'border-indigo-300 bg-indigo-50' : ''} onClick={() => setTab('tasks')}>
          משימות פנימיות
        </GhostButton>
      </div>

      {tab === 'form' ? (
        <>
          <Section title="תבניות מוכנות" hint="אפשר להוסיף מקטע ולערוך אותו אחר כך.">
            <div className="flex flex-wrap gap-2">
              {questionnairePresets().map((preset) => (
                <GhostButton
                  key={preset.presetKey}
                  disabled={readOnly || template.questionnaire.sections.some((section) => section.presetKey === preset.presetKey)}
                  onClick={() =>
                    update((draft) => {
                      draft.questionnaire.sections.push(preset)
                      return draft
                    })
                  }
                >
                  {preset.title}
                </GhostButton>
              ))}
              <PrimaryButton
                disabled={readOnly}
                onClick={() =>
                  update((draft) => {
                    draft.questionnaire.sections.push(blankSection('מקטע חדש'))
                    return draft
                  })
                }
              >
                <Plus className="h-4 w-4" />
                מקטע
              </PrimaryButton>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              סטטוס השאלון באירוע: טיוטה, נשלח, בתהליך, התקבל, דורש השלמה. הלקוח יכול לשמור ולהמשיך מהנייד.
            </p>
          </Section>

          {template.questionnaire.sections.length === 0 ? (
            <EmptyHint>אין שאלון. אפשר להפעיל תבנית גם בלי, והמערכת תסמן את זה בסיכום.</EmptyHint>
          ) : (
            template.questionnaire.sections.map((section, sectionIndex) => (
              <Section
                key={section.id}
                title={section.title || 'מקטע'}
                action={
                  <GhostButton
                    disabled={readOnly}
                    onClick={() =>
                      update((draft) => {
                        draft.questionnaire.sections.splice(sectionIndex, 1)
                        return draft
                      })
                    }
                  >
                    מחיקת מקטע
                  </GhostButton>
                }
              >
                <Field label="כותרת המקטע">
                  <TextInput
                    value={section.title}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.questionnaire.sections[sectionIndex].title = event.target.value
                        return draft
                      })
                    }
                  />
                </Field>
                <div className="mt-3 space-y-3">
                  {section.fields.map((field, fieldIndex) => (
                    <article key={field.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="סוג">
                          <SelectInput
                            value={field.type}
                            disabled={readOnly}
                            onChange={(event) =>
                              update((draft) => {
                                const next = blankField(event.target.value)
                                draft.questionnaire.sections[sectionIndex].fields[fieldIndex] = {
                                  ...next,
                                  id: field.id,
                                  label: field.label,
                                }
                                return draft
                              })
                            }
                          >
                            {FIELD_TYPES.map((type) => (
                              <option key={type.id} value={type.id}>{type.label}</option>
                            ))}
                          </SelectInput>
                        </Field>
                        <Field label={field.type === 'instruction' ? 'נוסח ההנחיה' : 'תווית'}>
                          <TextInput
                            value={field.label}
                            disabled={readOnly}
                            onChange={(event) =>
                              update((draft) => {
                                draft.questionnaire.sections[sectionIndex].fields[fieldIndex].label = event.target.value
                                return draft
                              })
                            }
                          />
                        </Field>
                      </div>
                      {field.type !== 'instruction' && (
                        <>
                          <Field label="טקסט עזר">
                            <TextInput
                              value={field.helperText}
                              disabled={readOnly}
                              onChange={(event) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].helperText = event.target.value
                                  return draft
                                })
                              }
                            />
                          </Field>
                          <div className="flex flex-wrap gap-4">
                            <Toggle
                              disabled={readOnly}
                              checked={field.required}
                              label="חובה"
                              onChange={(checked) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].required = checked
                                  return draft
                                })
                              }
                            />
                            <Toggle
                              disabled={readOnly}
                              checked={field.allowNotApplicable}
                              label="לא רלוונטי"
                              onChange={(checked) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].allowNotApplicable = checked
                                  return draft
                                })
                              }
                            />
                          </div>
                          <Field label="ערך ברירת מחדל">
                            <TextInput
                              value={field.defaultValue}
                              disabled={readOnly}
                              onChange={(event) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].defaultValue = event.target.value
                                  return draft
                                })
                              }
                            />
                          </Field>
                        </>
                      )}
                      {field.type === 'number' && (
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Field label="סוג מספר">
                            <SelectInput
                              value={field.numberKind}
                              disabled={readOnly}
                              onChange={(event) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].numberKind = event.target.value
                                  return draft
                                })
                              }
                            >
                              <option value="int">שלם</option>
                              <option value="decimal">עשרוני</option>
                            </SelectInput>
                          </Field>
                          <Field label="מינימום">
                            <TextInput
                              dir="ltr"
                              value={field.min ?? ''}
                              disabled={readOnly}
                              onChange={(event) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].min = numberOrNull(event.target.value)
                                  return draft
                                })
                              }
                            />
                          </Field>
                          <Field label="מקסימום">
                            <TextInput
                              dir="ltr"
                              value={field.max ?? ''}
                              disabled={readOnly}
                              onChange={(event) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].max = numberOrNull(event.target.value)
                                  return draft
                                })
                              }
                            />
                          </Field>
                        </div>
                      )}
                      {(field.type === 'single_choice' || field.type === 'multi_choice') && (
                        <div className="space-y-2">
                          <Field label="אפשרויות" hint="כל אפשרות בשורה.">
                            <TextArea
                              value={field.options.join('\n')}
                              disabled={readOnly}
                              onChange={(event) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].options = event.target.value.split('\n')
                                  return draft
                                })
                              }
                            />
                          </Field>
                          {field.type === 'multi_choice' && (
                            <Toggle
                              disabled={readOnly}
                              checked={field.allowOther}
                              label="לאפשר תשובת ״אחר״"
                              onChange={(checked) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].allowOther = checked
                                  return draft
                                })
                              }
                            />
                          )}
                        </div>
                      )}
                      {field.type === 'repeater' && (
                        <Field label="שם הפריט">
                          <TextInput
                            value={field.repeaterItemLabel}
                            disabled={readOnly}
                            onChange={(event) =>
                              update((draft) => {
                                draft.questionnaire.sections[sectionIndex].fields[fieldIndex].repeaterItemLabel = event.target.value
                                return draft
                              })
                            }
                          />
                        </Field>
                      )}
                      {field.type === 'location' && (
                        <div className="rounded-lg bg-slate-50 p-3">
                          <p className="mb-2 text-sm font-medium text-slate-700">תצוגה ללקוח: חיפוש כתובת וסימון במפה</p>
                          <LocationInput value={previewLocation} onChange={setPreviewLocation} disabled={readOnly} />
                        </div>
                      )}
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label="תנאי תצוגה">
                          <SelectInput
                            value={field.condition?.source || ''}
                            disabled={readOnly}
                            onChange={(event) =>
                              update((draft) => {
                                const source = event.target.value
                                draft.questionnaire.sections[sectionIndex].fields[fieldIndex].condition = source
                                  ? { source, fieldId: '', equals: '' }
                                  : null
                                return draft
                              })
                            }
                          >
                            <option value="">תמיד מוצג</option>
                            <option value="answer">לפי תשובה קודמת</option>
                            <option value="package">לפי חבילה</option>
                            <option value="event_type">לפי סוג אירוע</option>
                          </SelectInput>
                        </Field>
                        {field.condition?.source === 'answer' && (
                          <Field label="שדה">
                            <SelectInput
                              value={field.condition.fieldId}
                              disabled={readOnly}
                              onChange={(event) =>
                                update((draft) => {
                                  draft.questionnaire.sections[sectionIndex].fields[fieldIndex].condition.fieldId = event.target.value
                                  return draft
                                })
                              }
                            >
                              <option value="">בחרו שדה</option>
                              {fields
                                .filter((item) => item.id !== field.id)
                                .map((item) => (
                                  <option key={item.id} value={item.id}>{item.label || 'שדה ללא תווית'}</option>
                                ))}
                            </SelectInput>
                          </Field>
                        )}
                        {field.condition && (
                          <Field label="שווה ל">
                            {field.condition.source === 'package' ? (
                              <SelectInput
                                value={field.condition.equals}
                                disabled={readOnly}
                                onChange={(event) =>
                                  update((draft) => {
                                    draft.questionnaire.sections[sectionIndex].fields[fieldIndex].condition.equals = event.target.value
                                    return draft
                                  })
                                }
                              >
                                <option value="">בחרו חבילה</option>
                                {packages.map((pkg) => (
                                  <option key={pkg.id} value={pkg.id}>{pkg.name || 'חבילה ללא שם'}</option>
                                ))}
                              </SelectInput>
                            ) : (
                              <TextInput
                                value={field.condition.equals}
                                disabled={readOnly}
                                placeholder={field.condition.source === 'answer' ? 'true' : 'חתונה'}
                                onChange={(event) =>
                                  update((draft) => {
                                    draft.questionnaire.sections[sectionIndex].fields[fieldIndex].condition.equals = event.target.value
                                    return draft
                                  })
                                }
                              />
                            )}
                          </Field>
                        )}
                      </div>
                      <GhostButton
                        disabled={readOnly}
                        onClick={() =>
                          update((draft) => {
                            draft.questionnaire.sections[sectionIndex].fields.splice(fieldIndex, 1)
                            return draft
                          })
                        }
                      >
                        מחיקת שדה
                      </GhostButton>
                    </article>
                  ))}
                </div>
                <div className="mt-3">
                  <GhostButton
                    disabled={readOnly}
                    onClick={() =>
                      update((draft) => {
                        draft.questionnaire.sections[sectionIndex].fields.push(blankField('short_text'))
                        return draft
                      })
                    }
                  >
                    <Plus className="h-4 w-4" />
                    שדה
                  </GhostButton>
                </div>
              </Section>
            ))
          )}
        </>
      ) : (
        <Section
          title="משימות הכנה"
          hint="המועד יחסי לתאריך האירוע או לאישור. משימה יכולה להיות חסומה עד שהזוג עונה."
          action={
            <div className="flex gap-2">
              <GhostButton
                disabled={readOnly}
                onClick={() =>
                  update((draft) => {
                    if (draft.tasks.length === 0) draft.tasks = recommendedTasks()
                    return draft
                  })
                }
              >
                משימות מומלצות
              </GhostButton>
              <PrimaryButton
                disabled={readOnly}
                onClick={() =>
                  update((draft) => {
                    draft.tasks.push({
                      id: createId('task'),
                      title: '',
                      stage: 'pre_event',
                      assignee: '',
                      dueAnchor: 'event_date',
                      offsetDays: -1,
                      blockedOnCoupleInput: false,
                    })
                    return draft
                  })
                }
              >
                <Plus className="h-4 w-4" />
                משימה
              </PrimaryButton>
            </div>
          }
        >
          {template.tasks.length === 0 ? (
            <EmptyHint>אין משימות פנימיות.</EmptyHint>
          ) : (
            <div className="space-y-3">
              {template.tasks.map((task, index) => (
                <article key={task.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
                  <Field label="כותרת">
                    <TextInput
                      value={task.title}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.tasks[index].title = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="שלב">
                      <SelectInput
                        value={task.stage}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.tasks[index].stage = event.target.value
                            return draft
                          })
                        }
                      >
                        {TASK_STAGES.map((stage) => (
                          <option key={stage.id} value={stage.id}>{stage.label}</option>
                        ))}
                      </SelectInput>
                    </Field>
                    <Field label="אחראי">
                      <TextInput
                        value={task.assignee}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.tasks[index].assignee = event.target.value
                            return draft
                          })
                        }
                      />
                    </Field>
                    <Field label="עוגן מועד">
                      <SelectInput
                        value={task.dueAnchor}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.tasks[index].dueAnchor = event.target.value
                            return draft
                          })
                        }
                      >
                        <option value="event_date">תאריך האירוע</option>
                        <option value="approval">אישור</option>
                      </SelectInput>
                    </Field>
                    <Field label="הפרש בימים" hint="מספר שלילי הוא לפני העוגן.">
                      <TextInput
                        dir="ltr"
                        value={task.offsetDays}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.tasks[index].offsetDays = numberOrNull(event.target.value) ?? 0
                            return draft
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Toggle
                    disabled={readOnly}
                    checked={task.blockedOnCoupleInput}
                    label="חסומה עד שהזוג ממלא את השאלון"
                    onChange={(checked) =>
                      update((draft) => {
                        draft.tasks[index].blockedOnCoupleInput = checked
                        return draft
                      })
                    }
                  />
                  <GhostButton
                    disabled={readOnly}
                    onClick={() =>
                      update((draft) => {
                        draft.tasks.splice(index, 1)
                        return draft
                      })
                    }
                  >
                    מחיקת משימה
                  </GhostButton>
                </article>
              ))}
            </div>
          )}
        </Section>
      )}
    </div>
  )
}
