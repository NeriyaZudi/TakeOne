import { Plus } from 'lucide-react'
import { CONTRACT_VARIABLES, LEGAL_DISCLAIMER } from '../../../lib/projectTemplates/constants'
import { lockedWrapper, renderContract } from '../../../lib/projectTemplates/contract'
import { createId } from '../../../lib/projectTemplates/ids'
import { describeSchedule } from '../../../lib/projectTemplates/payments'
import { formatIls } from '../../../lib/projectTemplates/money'
import { useTemplateWizard } from '../wizardState'
import { EmptyHint, Field, GhostButton, PrimaryButton, Section, SelectInput, TextArea, TextInput, Toggle } from '../ui'

export default function StepContract() {
  const { template, update, readOnly } = useTemplateWizard()
  const firstPackage = template.services.flatMap((service) => service.packages)[0]
  const preview = renderContract(
    template,
    {
      client_name: 'דנה ויונתן',
      event_date: '12.06.2027',
      package_name: firstPackage?.name || 'חבילה',
      package_price: formatIls(firstPackage?.price ?? 0),
      payment_schedule: describeSchedule(template.installments) || 'לוח תשלומים',
      studio_name: 'הסטודיו',
    },
    {
      serviceIds: template.services.map((service) => service.id),
      packageIds: template.services.flatMap((service) => service.packages.map((pkg) => pkg.id)),
      addonIds: template.addons.map((addon) => addon.id),
    },
  )
  const wrapper = lockedWrapper()
  const packages = template.services.flatMap((service) =>
    service.packages.map((pkg) => ({ id: pkg.id, label: pkg.name || 'חבילה ללא שם' })),
  )

  function scopeValue(scope) {
    if (scope.kind === 'global') return 'global'
    if (scope.kind === 'service') return `service:${scope.serviceId}`
    if (scope.kind === 'package') return `package:${scope.packageId}`
    return `addon:${scope.addonId}`
  }

  function parseScope(value) {
    if (value === 'global') return { kind: 'global' }
    const [kind, id] = value.split(':')
    if (kind === 'service') return { kind: 'service', serviceId: id }
    if (kind === 'package') return { kind: 'package', packageId: id }
    return { kind: 'addon', addonId: id }
  }

  return (
    <div className="space-y-4">
      <Section title="מעטפת משפטית קבועה" hint="החלק הזה נעול. אפשר לערוך רק את הפתיחה ואת הסעיפים.">
        <ul className="space-y-2 text-sm text-slate-600">
          {wrapper.paragraphs.map((paragraph) => (
            <li key={paragraph}>{paragraph}</li>
          ))}
        </ul>
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{LEGAL_DISCLAIMER}</p>
        <div className="mt-3">
          <Toggle
            disabled={readOnly}
            checked={template.contract.disclaimerAccepted}
            label="קראתי שאין כאן ייעוץ משפטי, ושהאחריות על נוסח החוזה היא שלי"
            onChange={(checked) =>
              update((draft) => {
                draft.contract.disclaimerAccepted = checked
                return draft
              })
            }
          />
        </div>
      </Section>

      <Section title="פתיחה מותאמת">
        <Field label="טקסט פתיחה" hint="אפשר להדביק נוסח ולהשתמש במשתנים כמו {{client_name}}.">
          <TextArea
            value={template.contract.customIntro}
            disabled={readOnly}
            onChange={(event) =>
              update((draft) => {
                draft.contract.customIntro = event.target.value
                return draft
              })
            }
          />
        </Field>
        <div className="mt-3 flex flex-wrap gap-2">
          {CONTRACT_VARIABLES.map((variable) => (
            <GhostButton
              key={variable.id}
              disabled={readOnly}
              onClick={() =>
                update((draft) => {
                  draft.contract.customIntro = `${draft.contract.customIntro} ${variable.token}`.trim()
                  return draft
                })
              }
            >
              {variable.label}
            </GhostButton>
          ))}
        </div>
      </Section>

      <Section
        title="סעיפים חכמים"
        hint="סעיף גלובלי נכנס לכל חוזה. סעיף מותנה נכנס רק אם נבחרו השירות, החבילה או התוספת."
        action={
          <PrimaryButton
            disabled={readOnly}
            onClick={() =>
              update((draft) => {
                draft.contract.blocks.push({
                  id: createId('block'),
                  title: '',
                  body: '',
                  scope: { kind: 'global' },
                })
                return draft
              })
            }
          >
            <Plus className="h-4 w-4" />
            סעיף
          </PrimaryButton>
        }
      >
        {template.contract.blocks.length === 0 ? (
          <EmptyHint>אין סעיפים מותאמים.</EmptyHint>
        ) : (
          <div className="space-y-3">
            {template.contract.blocks.map((block, index) => (
              <article key={block.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
                <Field label="כותרת">
                  <TextInput
                    value={block.title}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.contract.blocks[index].title = event.target.value
                        return draft
                      })
                    }
                  />
                </Field>
                <Field label="נוסח">
                  <TextArea
                    value={block.body}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.contract.blocks[index].body = event.target.value
                        return draft
                      })
                    }
                  />
                </Field>
                <Field label="היקף">
                  <SelectInput
                    value={scopeValue(block.scope)}
                    disabled={readOnly}
                    onChange={(event) =>
                      update((draft) => {
                        draft.contract.blocks[index].scope = parseScope(event.target.value)
                        return draft
                      })
                    }
                  >
                    <option value="global">בכל חוזה</option>
                    {template.services.map((service) => (
                      <option key={service.id} value={`service:${service.id}`}>
                        שירות: {service.name || 'ללא שם'}
                      </option>
                    ))}
                    {packages.map((pkg) => (
                      <option key={pkg.id} value={`package:${pkg.id}`}>
                        חבילה: {pkg.label}
                      </option>
                    ))}
                    {template.addons.map((addon) => (
                      <option key={addon.id} value={`addon:${addon.id}`}>
                        תוספת: {addon.name || 'ללא שם'}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <GhostButton
                  disabled={readOnly}
                  onClick={() =>
                    update((draft) => {
                      draft.contract.blocks.splice(index, 1)
                      return draft
                    })
                  }
                >
                  מחיקת סעיף
                </GhostButton>
              </article>
            ))}
          </div>
        )}
      </Section>

      <Section title="תצוגה מקדימה" hint="עריכה באירוע מסוים לא תשנה את התבנית הזו.">
        <div className="space-y-2 text-sm text-slate-700">
          {preview.intro && <p>{preview.intro}</p>}
          {preview.wrapper.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {preview.blocks.map((block) => (
            <div key={block.id}>
              <p className="font-medium">{block.title}</p>
              <p>{block.body}</p>
            </div>
          ))}
        </div>
      </Section>
    </div>
  )
}
