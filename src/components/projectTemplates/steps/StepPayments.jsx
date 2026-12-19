import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { MILESTONES, PAYEE_ROLES } from '../../../lib/projectTemplates/constants'
import { formatIls } from '../../../lib/projectTemplates/money'
import {
  addInstallment,
  resolveInstallmentAmounts,
  suggestedSchedule,
} from '../../../lib/projectTemplates/payments'
import { useTemplateWizard } from '../wizardState'
import {
  EmptyHint,
  Field,
  GhostButton,
  PrimaryButton,
  Section,
  SelectInput,
  TextInput,
  Toggle,
} from '../ui'
import { numberOrNull } from '../formValues'

const STAGES = [
  'מועד הגבייה מגיע.',
  'הלקוח מדווח על התשלום: שם המשלם, סכום, תאריך ואמצעי. אפשר לפצל בין כמה משלמים. מעל 5,000 ₪ חובה מספר זהות תקין.',
  'הצלם מאשר ידנית שהכסף התקבל.',
  'במסלולי Pro ומעלה אפשר להפיק חשבונית או קבלה אוטומטית אחרי האישור.',
]

export default function StepPayments() {
  const { template, update, readOnly } = useTemplateWizard()
  const [sampleDeal, setSampleDeal] = useState(10000)
  const resolved = useMemo(
    () => resolveInstallmentAmounts(template.installments, Number(sampleDeal) || 0),
    [template.installments, sampleDeal],
  )

  return (
    <div className="space-y-4">
      <Section title="מודל גבייה" hint="התשלום האחרון תמיד משלים את העסקה, כדי שלא יישאר פער של אגורות.">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['percentage', 'אחוזים'],
            ['fixed', 'סכומים קבועים'],
            ['hybrid', 'משולב'],
          ].map(([id, label]) => (
            <GhostButton
              key={id}
              disabled={readOnly}
              className={template.collectionModel === id ? 'border-indigo-300 bg-indigo-50' : ''}
              onClick={() =>
                update((draft) => {
                  draft.collectionModel = id
                  return draft
                })
              }
            >
              {label}
            </GhostButton>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <GhostButton
            disabled={readOnly}
            onClick={() =>
              update((draft) => {
                draft.installments = suggestedSchedule(draft.collectionModel)
                return draft
              })
            }
          >
            לוח לדוגמה
          </GhostButton>
          <PrimaryButton
            disabled={readOnly}
            onClick={() =>
              update((draft) => {
                draft.installments = addInstallment(draft.installments, draft.collectionModel)
                return draft
              })
            }
          >
            <Plus className="h-4 w-4" />
            תשלום
          </PrimaryButton>
        </div>
      </Section>

      <Section title="לוח תשלומים">
        {template.installments.length === 0 ? (
          <EmptyHint>עדיין אין תשלומים.</EmptyHint>
        ) : (
          <div className="space-y-3">
            {template.installments.map((item, index) => (
              <article key={item.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="שם התשלום">
                    <TextInput
                      value={item.label}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.installments[index].label = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                  {template.collectionModel === 'hybrid' && !item.isBalance && (
                    <Field label="סוג">
                      <SelectInput
                        value={item.model}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.installments[index].model = event.target.value
                            return draft
                          })
                        }
                      >
                        <option value="percentage">אחוז</option>
                        <option value="fixed">סכום קבוע</option>
                      </SelectInput>
                    </Field>
                  )}
                  {item.isBalance ? (
                    <Field label="סכום" hint="היתרה מחושבת אוטומטית לפי העסקה.">
                      <TextInput
                        disabled
                        value={
                          template.collectionModel === 'percentage'
                            ? `${item.percentage ?? 0}%`
                            : 'יתרת העסקה'
                        }
                      />
                    </Field>
                  ) : item.model === 'percentage' && template.collectionModel !== 'fixed' ? (
                    <Field label="אחוז מהעסקה">
                      <TextInput
                        dir="ltr"
                        value={item.percentage ?? ''}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.installments[index].percentage = numberOrNull(event.target.value)
                            return draft
                          })
                        }
                      />
                    </Field>
                  ) : (
                    <Field label="סכום קבוע">
                      <TextInput
                        dir="ltr"
                        value={item.amount ?? ''}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.installments[index].amount = numberOrNull(event.target.value)
                            return draft
                          })
                        }
                      />
                    </Field>
                  )}
                  <Field label="מועד">
                    <SelectInput
                      value={item.milestone}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.installments[index].milestone = event.target.value
                          return draft
                        })
                      }
                    >
                      {MILESTONES.map((milestone) => (
                        <option key={milestone.id} value={milestone.id}>{milestone.label}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  {item.milestone === 'days_before_event' && (
                    <Field label="ימים לפני האירוע">
                      <TextInput
                        dir="ltr"
                        value={item.daysBeforeEvent ?? ''}
                        disabled={readOnly}
                        onChange={(event) =>
                          update((draft) => {
                            draft.installments[index].daysBeforeEvent = numberOrNull(event.target.value)
                            return draft
                          })
                        }
                      />
                    </Field>
                  )}
                  <Field label="מקבל התשלום">
                    <SelectInput
                      value={item.payeeRole}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.installments[index].payeeRole = event.target.value
                          return draft
                        })
                      }
                    >
                      {PAYEE_ROLES.map((role) => (
                        <option key={role.id} value={role.id}>{role.label}</option>
                      ))}
                    </SelectInput>
                  </Field>
                  <Field label="שם המקבל">
                    <TextInput
                      value={item.payeeName}
                      disabled={readOnly}
                      placeholder="ריק = הסטודיו"
                      onChange={(event) =>
                        update((draft) => {
                          draft.installments[index].payeeName = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                </div>
                <Toggle
                  disabled={readOnly}
                  checked={item.requireClientPaymentReport}
                  label="לדרוש דיווח תשלום מהלקוח לפני הפקת חשבונית"
                  onChange={(checked) =>
                    update((draft) => {
                      draft.installments[index].requireClientPaymentReport = checked
                      return draft
                    })
                  }
                />
                {!item.isBalance && (
                  <GhostButton
                    disabled={readOnly}
                    onClick={() =>
                      update((draft) => {
                        draft.installments.splice(index, 1)
                        return draft
                      })
                    }
                  >
                    מחיקת תשלום
                  </GhostButton>
                )}
              </article>
            ))}
          </div>
        )}
      </Section>

      <Section title="בדיקת איזון" hint="הסכומים מחושבים באגורות, והיתרה סוגרת את העסקה.">
        <Field label="סכום עסקה לדוגמה">
          <TextInput dir="ltr" value={sampleDeal} onChange={(event) => setSampleDeal(event.target.value)} />
        </Field>
        {template.installments.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-slate-700">
            {resolved.rows.map((row) => {
              const item = template.installments.find((entry) => entry.id === row.id)
              return (
                <li key={row.id} className="flex justify-between gap-3">
                  <span>{item?.label || 'תשלום'}</span>
                  <span dir="ltr">{formatIls(row.amount)}</span>
                </li>
              )
            })}
          </ul>
        )}
        {!resolved.ok && resolved.error && <p className="mt-2 text-sm text-red-600">{resolved.error}</p>}
      </Section>

      <Section title="אמצעי תשלום">
        <div className="space-y-4">
          <div>
            <Toggle
              disabled={readOnly}
              checked={template.paymentMethods.bank.enabled}
              label="העברה בנקאית"
              onChange={(checked) =>
                update((draft) => {
                  draft.paymentMethods.bank.enabled = checked
                  return draft
                })
              }
            />
            {template.paymentMethods.bank.enabled && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {[
                  ['bankName', 'בנק'],
                  ['branch', 'סניף'],
                  ['account', 'חשבון'],
                  ['accountName', 'שם בעל החשבון'],
                ].map(([key, label]) => (
                  <Field key={key} label={label}>
                    <TextInput
                      value={template.paymentMethods.bank[key]}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.paymentMethods.bank[key] = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                ))}
              </div>
            )}
          </div>
          {[
            ['bit', 'ביט'],
            ['paybox', 'פייבוקס'],
          ].map(([key, label]) => (
            <div key={key}>
              <Toggle
                disabled={readOnly}
                checked={template.paymentMethods[key].enabled}
                label={label}
                onChange={(checked) =>
                  update((draft) => {
                    draft.paymentMethods[key].enabled = checked
                    return draft
                  })
                }
              />
              {template.paymentMethods[key].enabled && (
                <div className="mt-3">
                  <Field label="טלפון">
                    <TextInput
                      dir="ltr"
                      value={template.paymentMethods[key].phone}
                      disabled={readOnly}
                      onChange={(event) =>
                        update((draft) => {
                          draft.paymentMethods[key].phone = event.target.value
                          return draft
                        })
                      }
                    />
                  </Field>
                </div>
              )}
            </div>
          ))}
          <div>
            <Toggle
              disabled={readOnly}
              checked={template.paymentMethods.checkoutLink.enabled}
              label="קישור סליקה חיצוני"
              onChange={(checked) =>
                update((draft) => {
                  draft.paymentMethods.checkoutLink.enabled = checked
                  return draft
                })
              }
            />
            {template.paymentMethods.checkoutLink.enabled && (
              <div className="mt-3">
                <Field label="כתובת" hint="חייבת להתחיל ב-https://">
                  <TextInput
                    dir="ltr"
                    value={template.paymentMethods.checkoutLink.url}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.paymentMethods.checkoutLink.url = event.target.value
                        return draft
                      })
                    }
                  />
                </Field>
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section title="איך הגבייה עובדת באירוע">
        <ol className="list-decimal space-y-2 pe-5 text-sm text-slate-700">
          {STAGES.map((stage) => (
            <li key={stage}>{stage}</li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-slate-500">
          סטטוס תשלום: ממתין ← דווח וממתין לאישור ← אושר ללא חשבונית ← אושר והופקה חשבונית.
        </p>
      </Section>
    </div>
  )
}
