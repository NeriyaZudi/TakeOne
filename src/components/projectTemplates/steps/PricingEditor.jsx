import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  PRICING_EFFECTS,
  PRICING_OPERATORS,
  PRICING_VARIABLES,
  SMART_UNITS,
} from '../../../lib/projectTemplates/constants'
import { createId } from '../../../lib/projectTemplates/ids'
import { commitAdvancedRule, describeRule, emptyRule, ruleHealth } from '../../../lib/projectTemplates/pricing'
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

export default function PricingEditor() {
  const { template, update, readOnly } = useTemplateWizard()
  const [mode, setMode] = useState('simple')
  const [draft, setDraft] = useState(() => emptyRule(createId('rule')))
  const [ruleError, setRuleError] = useState('')
  const health = ruleHealth(template.advancedRules)
  const travel = template.smartPricing.travel
  const overtime = template.smartPricing.overtime
  const split = template.smartPricing.splitLocation

  function patchPricing(recipe) {
    update((current) => {
      recipe(current.smartPricing)
      return current
    })
  }

  function saveRule() {
    const result = commitAdvancedRule(template.advancedRules, draft)
    if (!result.ok) {
      setRuleError(result.error)
      return
    }
    update((current) => {
      current.advancedRules = result.rules
      return current
    })
    setDraft(emptyRule(createId('rule')))
    setRuleError('')
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <GhostButton className={mode === 'simple' ? 'border-indigo-300 bg-indigo-50' : ''} onClick={() => setMode('simple')}>
          מצב פשוט
        </GhostButton>
        <GhostButton className={mode === 'advanced' ? 'border-indigo-300 bg-indigo-50' : ''} onClick={() => setMode('advanced')}>
          בונה כללים
        </GhostButton>
      </div>

      {mode === 'simple' ? (
        <Section title="תמחור חכם" hint="הפעילו כלל ומלאו את המספרים בתוך המשפט.">
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 p-3">
              <Toggle
                disabled={readOnly}
                checked={travel.enabled}
                label="תוספת נסיעה"
                onChange={(checked) => patchPricing((pricing) => { pricing.travel.enabled = checked })}
              />
              <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                <TextInput
                  dir="ltr"
                  className="w-24"
                  inputMode="decimal"
                  disabled={readOnly || !travel.enabled}
                  value={travel.amountPerKm ?? ''}
                  onChange={(event) => patchPricing((pricing) => { pricing.travel.amountPerKm = numberOrNull(event.target.value) })}
                />
                ₪ לכל ק״מ מעבר ל-
                <TextInput
                  dir="ltr"
                  className="w-24"
                  inputMode="decimal"
                  disabled={readOnly || !travel.enabled}
                  value={travel.beyondKm ?? ''}
                  onChange={(event) => patchPricing((pricing) => { pricing.travel.beyondKm = numberOrNull(event.target.value) })}
                />
                ק״מ מנקודת המוצא
              </p>
              <div className="mt-3">
                <Field label="אזורים מוחרגים" hint="מופרדים בפסיק. באזורים האלה התוספת לא חלה.">
                  <TextInput
                    disabled={readOnly || !travel.enabled}
                    value={travel.excludedRegions.join(', ')}
                    onChange={(event) =>
                      patchPricing((pricing) => {
                        pricing.travel.excludedRegions = event.target.value
                          .split(',')
                          .map((item) => item.trim())
                          .filter(Boolean)
                      })
                    }
                  />
                </Field>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <Toggle
                disabled={readOnly}
                checked={overtime.enabled}
                label="שעות נוספות"
                onChange={(checked) => patchPricing((pricing) => { pricing.overtime.enabled = checked })}
              />
              <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                <TextInput
                  dir="ltr"
                  className="w-24"
                  inputMode="decimal"
                  disabled={readOnly || !overtime.enabled}
                  value={overtime.amountPerHour ?? ''}
                  onChange={(event) => patchPricing((pricing) => { pricing.overtime.amountPerHour = numberOrNull(event.target.value) })}
                />
                ₪ לשעה אחרי
                <TextInput
                  dir="ltr"
                  type="time"
                  className="w-32"
                  disabled={readOnly || !overtime.enabled}
                  value={overtime.afterTime}
                  onChange={(event) => patchPricing((pricing) => { pricing.overtime.afterTime = event.target.value })}
                />
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <Toggle
                disabled={readOnly}
                checked={split.enabled}
                label="פיצול מיקומים"
                onChange={(checked) => patchPricing((pricing) => { pricing.splitLocation.enabled = checked })}
              />
              <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                <TextInput
                  dir="ltr"
                  className="w-24"
                  inputMode="decimal"
                  disabled={readOnly || !split.enabled}
                  value={split.amount ?? ''}
                  onChange={(event) => patchPricing((pricing) => { pricing.splitLocation.amount = numberOrNull(event.target.value) })}
                />
                ₪ אם זמן הנסיעה בין מקום ההכנות לאולם עולה על
                <TextInput
                  dir="ltr"
                  className="w-24"
                  inputMode="numeric"
                  disabled={readOnly || !split.enabled}
                  value={split.minutesThreshold ?? ''}
                  onChange={(event) => patchPricing((pricing) => { pricing.splitLocation.minutesThreshold = numberOrNull(event.target.value) })}
                />
                דקות
              </p>
            </div>

            {template.smartPricing.custom.map((rule, index) => (
              <div key={rule.id} className="rounded-xl border border-slate-200 p-3">
                <Toggle
                  disabled={readOnly}
                  checked={rule.enabled}
                  label={rule.label || 'תמחור חכם'}
                  onChange={(checked) => patchPricing((pricing) => { pricing.custom[index].enabled = checked })}
                />
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Field label="שם הכלל">
                    <TextInput
                      value={rule.label}
                      disabled={readOnly}
                      onChange={(event) => patchPricing((pricing) => { pricing.custom[index].label = event.target.value })}
                    />
                  </Field>
                  <Field label="סכום">
                    <TextInput
                      dir="ltr"
                      value={rule.amount ?? ''}
                      disabled={readOnly}
                      onChange={(event) => patchPricing((pricing) => { pricing.custom[index].amount = numberOrNull(event.target.value) })}
                    />
                  </Field>
                  <Field label="יחידה">
                    <SelectInput
                      value={rule.unit}
                      disabled={readOnly}
                      onChange={(event) => patchPricing((pricing) => { pricing.custom[index].unit = event.target.value })}
                    >
                      {SMART_UNITS.map((unit) => (
                        <option key={unit.id} value={unit.id}>{unit.label}</option>
                      ))}
                    </SelectInput>
                  </Field>
                </div>
                <div className="mt-3">
                  <GhostButton
                    disabled={readOnly}
                    onClick={() => patchPricing((pricing) => { pricing.custom.splice(index, 1) })}
                  >
                    הסרה
                  </GhostButton>
                </div>
              </div>
            ))}

            <GhostButton
              disabled={readOnly}
              onClick={() =>
                patchPricing((pricing) => {
                  pricing.custom.push({ id: createId('smart'), enabled: true, label: '', amount: null, unit: 'fixed' })
                })
              }
            >
              <Plus className="h-4 w-4" />
              הוספת תמחור חכם
            </GhostButton>
          </div>
        </Section>
      ) : (
        <Section title="בונה כללים" hint="כלל עם תנאי זהה, או לולאה בין כללים, לא יישמר.">
          {template.advancedRules.length === 0 ? (
            <EmptyHint>אין כללים מתקדמים.</EmptyHint>
          ) : (
            <ul className="mb-4 space-y-2">
              {template.advancedRules.map((rule) => {
                const status = health[rule.id] || 'valid'
                return (
                  <li key={rule.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
                    <div>
                      <p className="text-sm text-slate-800">{describeRule(rule)}</p>
                      <p className={`mt-1 text-xs font-medium ${status === 'valid' ? 'text-emerald-700' : 'text-red-600'}`}>
                        {status === 'valid' ? 'כלל תקין' : status === 'cycle' ? 'לולאה אינסופית' : 'כלל מתנגש'}
                      </p>
                    </div>
                    <GhostButton
                      disabled={readOnly}
                      onClick={() =>
                        update((current) => {
                          current.advancedRules = current.advancedRules.filter((item) => item.id !== rule.id)
                          return current
                        })
                      }
                    >
                      הסרה
                    </GhostButton>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="אם">
              <SelectInput value={draft.variable} onChange={(event) => setDraft({ ...draft, variable: event.target.value })}>
                {PRICING_VARIABLES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </SelectInput>
            </Field>
            <Field label="אופרטור">
              <SelectInput value={draft.operator} onChange={(event) => setDraft({ ...draft, operator: event.target.value })}>
                {PRICING_OPERATORS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </SelectInput>
            </Field>
            <Field label="ערך">
              <TextInput dir="ltr" value={draft.threshold} onChange={(event) => setDraft({ ...draft, threshold: event.target.value })} />
            </Field>
            <Field label="אז">
              <SelectInput value={draft.effect} onChange={(event) => setDraft({ ...draft, effect: event.target.value })}>
                {PRICING_EFFECTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </SelectInput>
            </Field>
            <Field label="סכום או אחוז">
              <TextInput dir="ltr" value={draft.amount} onChange={(event) => setDraft({ ...draft, amount: event.target.value })} />
            </Field>
          </div>
          {draft.effect === 'add_percent' && template.advancedRules.length > 0 && (
            <fieldset className="mt-3">
              <legend className="text-sm font-medium text-slate-700">האחוז מחושב אחרי הכללים</legend>
              <div className="mt-2 flex flex-wrap gap-3">
                {template.advancedRules.map((rule) => (
                  <Toggle
                    key={rule.id}
                    checked={draft.basedOnRuleIds.includes(rule.id)}
                    label={describeRule(rule)}
                    onChange={(checked) =>
                      setDraft({
                        ...draft,
                        basedOnRuleIds: checked
                          ? [...draft.basedOnRuleIds, rule.id]
                          : draft.basedOnRuleIds.filter((id) => id !== rule.id),
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
          )}
          {ruleError && <p className="mt-3 text-sm text-red-600">{ruleError}</p>}
          <div className="mt-3">
            <PrimaryButton onClick={saveRule} disabled={readOnly}>שמירת כלל</PrimaryButton>
          </div>
        </Section>
      )}
    </div>
  )
}
