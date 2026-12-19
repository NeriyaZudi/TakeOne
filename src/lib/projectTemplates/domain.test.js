import { describe, expect, it } from 'vitest'
import { blankPackage, blankService, blankTemplate, normalizeTemplate } from './defaults'
import { editSnapshotClause, renderContract, renderSnapshotContract } from './contract'
import { commitAdvancedRule, quoteTotal, ruleHealth, travelSurcharge } from './pricing'
import {
  isValidIsraeliId,
  nextInstallmentStatus,
  resolveInstallmentAmounts,
  suggestedSchedule,
  validatePaymentReport,
} from './payments'
import { isFieldVisible, validateAnswer } from './questionnaire'
import { applyTemplateToSnapshot, buildEventSnapshot, duplicateTemplate } from './snapshot'
import { blockingIssues } from './validation'

function weddingTemplate() {
  const template = blankTemplate({ studioId: 'studio-1', createdByUid: 'user-1' })
  template.id = 'tpl-1'
  template.name = 'חתונה'
  const service = blankService()
  service.name = 'סטילס'
  const pkg = blankPackage(service.id)
  pkg.name = 'חבילת בסיס'
  pkg.price = 10000
  service.packages = [pkg]
  template.services = [service]
  template.installments = suggestedSchedule('percentage')
  template.paymentMethods.bit = { enabled: true, phone: '0501234567' }
  template.contract.disclaimerAccepted = true
  return normalizeTemplate(template)
}

describe('snapshot isolation', () => {
  it('keeps an event copy unchanged after the template is edited', () => {
    const template = weddingTemplate()
    const snapshot = buildEventSnapshot(template, {
      createdByUid: 'user-1',
      clientName: 'דנה',
      selectedPackageIds: [template.services[0].packages[0].id],
    })
    template.name = 'חתונה מעודכנת'
    template.services[0].packages[0].price = 1
    expect(snapshot.templateSnapshot.name).toBe('חתונה')
    expect(snapshot.templateSnapshot.services[0].packages[0].price).toBe(10000)
  })

  it('replaces the frozen copy only after an explicit confirmation', () => {
    const template = weddingTemplate()
    const snapshot = buildEventSnapshot(template, { createdByUid: 'user-1' })
    template.revision = 2
    template.name = 'חתונה מעודכנת'
    expect(() => applyTemplateToSnapshot(snapshot, template, { confirmed: false, byUid: 'user-1' })).toThrow(
      'עדכון אירוע קיים דורש אישור מפורש',
    )
    const applied = applyTemplateToSnapshot(snapshot, template, { confirmed: true, byUid: 'user-1' })
    expect(applied.templateSnapshot.name).toBe('חתונה מעודכנת')
    expect(applied.sourceRevision).toBe(2)
    expect(applied.paymentStates).toEqual(snapshot.paymentStates)
  })

  it('edits a clause on the event without changing the parent template', () => {
    const template = weddingTemplate()
    template.contract.blocks = [
      { id: 'block-1', title: 'צלם נוסף', body: 'יתווסף צלם', scope: { kind: 'global' } },
    ]
    const snapshot = buildEventSnapshot(template, { createdByUid: 'user-1' })
    const edited = editSnapshotClause(snapshot, 'block-1', 'נוסח לאירוע הזה בלבד')
    expect(template.contract.blocks[0].body).toBe('יתווסף צלם')
    const rendered = renderSnapshotContract(edited, { client_name: 'דנה' })
    expect(rendered.blocks[0].body).toBe('נוסח לאירוע הזה בלבד')
  })
})

describe('duplicateTemplate', () => {
  it('assigns new ids and keeps addon links pointing at the copied package', () => {
    const template = weddingTemplate()
    const packageId = template.services[0].packages[0].id
    template.addons = [
      {
        id: 'addon-1',
        serviceId: template.services[0].id,
        name: 'אלבום',
        description: '',
        price: 800,
        calcMethod: 'fixed',
        availablePackageIds: [packageId],
        changesCrewScope: false,
        contractClauseId: null,
      },
    ]
    const copy = duplicateTemplate(template)
    expect(copy.status).toBe('draft')
    expect(copy.name).toBe('חתונה (עותק)')
    expect(copy.services[0].packages[0].id).not.toBe(packageId)
    expect(copy.addons[0].availablePackageIds[0]).toBe(copy.services[0].packages[0].id)
  })
})

describe('payments', () => {
  it('balances a percentage schedule and resolves amounts that sum to the deal', () => {
    const schedule = suggestedSchedule('percentage')
    expect(schedule[1].isBalance).toBe(true)
    expect(schedule[1].percentage).toBe(70)
    const resolved = resolveInstallmentAmounts(schedule, 10000)
    expect(resolved.ok).toBe(true)
    if (resolved.ok) {
      expect(resolved.rows.map((row) => row.amount)).toEqual([3000, 7000])
    }
  })

  it('puts rounding remainder on the balance installment', () => {
    const schedule = suggestedSchedule('percentage')
    schedule[0].percentage = 33.33
    const balanced = normalizeTemplate({
      ...blankTemplate({ studioId: 's', createdByUid: 'u' }),
      collectionModel: 'percentage',
      installments: schedule,
    }).installments
    const resolved = resolveInstallmentAmounts(balanced, 10)
    expect(resolved.ok).toBe(true)
    if (resolved.ok) {
      const sum = resolved.rows.reduce((total, row) => total + Math.round(row.amount * 100), 0)
      expect(sum).toBe(1000)
    }
  })

  it('requires a valid id only when one payer pays more than 5000', () => {
    expect(isValidIsraeliId('123456782')).toBe(true)
    expect(isValidIsraeliId('123456789')).toBe(false)
    const errors = validatePaymentReport(
      [{ name: 'דנה', amount: 6000, date: '2026-12-01', method: 'bit', idNumber: '' }],
      6000,
    )
    expect(errors).toContain('בתשלום מעל 5,000 ₪ חובה מספר זהות תקין')
    expect(
      validatePaymentReport(
        [
          { name: 'דנה', amount: 3000, date: '2026-12-01', method: 'bit', idNumber: '' },
          { name: 'יונתן', amount: 3000, date: '2026-12-01', method: 'bit', idNumber: '' },
        ],
        6000,
      ),
    ).toEqual([])
  })

  it('moves an installment through the collection statuses', () => {
    expect(nextInstallmentStatus('pending', 'submit_report', true)).toBe('submitted_awaiting_approval')
    expect(nextInstallmentStatus('submitted_awaiting_approval', 'confirm_receipt', true)).toBe('approved_no_invoice')
    expect(nextInstallmentStatus('approved_no_invoice', 'issue_invoice', true)).toBe('approved_invoiced')
    expect(nextInstallmentStatus('pending', 'confirm_receipt', false)).toBe('approved_no_invoice')
    expect(nextInstallmentStatus('pending', 'confirm_receipt', true)).toBeNull()
  })
})

describe('pricing', () => {
  it('skips travel surcharge in an excluded region', () => {
    const rule = { enabled: true, amountPerKm: 5, beyondKm: 30, excludedRegions: ['אילת'] }
    expect(travelSurcharge(40, 'תל אביב', rule)).toBe(50)
    expect(travelSurcharge(40, 'אילת', rule)).toBe(0)
  })

  it('rejects a second rule with the same condition and a dependency cycle', () => {
    const first = {
      id: 'a',
      variable: 'guest_count',
      operator: '>',
      threshold: 100,
      effect: 'add_fixed',
      amount: 500,
      basedOnRuleIds: [],
    }
    const duplicate = commitAdvancedRule([first], { ...first, id: 'b', amount: 800 })
    expect(duplicate.ok).toBe(false)
    const looped = commitAdvancedRule(
      [{ ...first, effect: 'add_percent', amount: 10, basedOnRuleIds: ['b'] }],
      {
        id: 'b',
        variable: 'distance_km',
        operator: '>',
        threshold: 20,
        effect: 'add_percent',
        amount: 5,
        basedOnRuleIds: ['a'],
      },
    )
    expect(looped.ok).toBe(false)
    if (!looped.ok) expect(looped.error).toContain('לולאה')
  })

  it('applies a matching percent rule on top of the base price', () => {
    const result = quoteTotal(
      1000,
      {
        travel: { enabled: false, amountPerKm: null, beyondKm: null, excludedRegions: [] },
        overtime: { enabled: false, amountPerHour: null, afterTime: '22:00' },
        splitLocation: { enabled: false, amount: null, minutesThreshold: 30 },
        custom: [],
      },
      [
        {
          id: 'a',
          variable: 'guest_count',
          operator: '>',
          threshold: 100,
          effect: 'add_percent',
          amount: 10,
          basedOnRuleIds: [],
        },
      ],
      { guest_count: 150 },
    )
    expect(result).toEqual({ ok: true, total: 1100 })
  })

  it('marks overlapping minimum prices as conflicting', () => {
    const health = ruleHealth([
      {
        id: 'a',
        variable: 'guest_count',
        operator: '>',
        threshold: 50,
        effect: 'override_minimum',
        amount: 4000,
        basedOnRuleIds: [],
      },
      {
        id: 'b',
        variable: 'guest_count',
        operator: '>',
        threshold: 80,
        effect: 'override_minimum',
        amount: 6000,
        basedOnRuleIds: [],
      },
    ])
    expect(health.a).toBe('conflict')
    expect(health.b).toBe('conflict')
  })
})

describe('contract and questionnaire', () => {
  it('includes a conditional clause only when the add-on is selected', () => {
    const rendered = renderContract(
      {
        contract: {
          customIntro: 'שלום {{client_name}}',
          disclaimerAccepted: true,
          lockedWrapperVersion: '2026-01',
          blocks: [
            { id: 'g', title: 'כללי', body: 'סעיף קבוע', scope: { kind: 'global' } },
            { id: 'a', title: 'תוספת', body: 'צלם נוסף', scope: { kind: 'addon', addonId: 'addon-1' } },
          ],
        },
      },
      { client_name: 'דנה' },
      { serviceIds: [], packageIds: [], addonIds: [] },
    )
    expect(rendered.intro).toBe('שלום דנה')
    expect(rendered.blocks.map((block) => block.id)).toEqual(['g'])
  })

  it('hides a field until the controlling answer matches', () => {
    const field = {
      id: 'loc',
      type: 'location',
      label: 'כתובת חוץ',
      helperText: '',
      required: true,
      allowNotApplicable: false,
      defaultValue: '',
      numberKind: 'int',
      min: null,
      max: null,
      options: [],
      allowOther: false,
      repeaterItemLabel: '',
      repeaterColumns: [],
      condition: { source: 'answer', fieldId: 'outdoor', equals: 'true' },
    }
    expect(isFieldVisible(field, { answers: { outdoor: 'false' } })).toBe(false)
    expect(isFieldVisible(field, { answers: { outdoor: 'true' } })).toBe(true)
    expect(validateAnswer({ ...field, type: 'email', condition: null }, 'not-an-email')).toBe('אימייל לא תקין')
  })
})

describe('activation', () => {
  it('blocks a blank draft and accepts a complete template', () => {
    const blank = blankTemplate({ studioId: 's', createdByUid: 'u' })
    expect(blockingIssues(blank).some((issue) => issue.message === 'חסר שם לתבנית')).toBe(true)
    expect(blockingIssues(weddingTemplate())).toEqual([])
  })
})
