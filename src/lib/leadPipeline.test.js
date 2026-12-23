import { describe, expect, it } from 'vitest'
import { nextAction, presentStages } from './leadPipeline'

describe('presentStages', () => {
  it('skips discovery and negotiation when the history never entered them', () => {
    const states = Object.fromEntries(presentStages({
      status: 'CONTRACT_SIGNED',
      statusHistory: [{ status: 'PROPOSAL_SENT' }, { status: 'CONTRACT_SIGNED' }],
    }).map((stage) => [stage.status, stage.state]))

    expect(states.NEW).toBe('done')
    expect(states.DISCOVERY).toBe('skipped')
    expect(states.NEGOTIATION).toBe('skipped')
    expect(states.CONTRACT_SIGNED).toBe('attention')
    expect(states.WON).toBe('upcoming')
  })

  it('hides the path for filtered leads and freezes a loss at the stage it left', () => {
    expect(presentStages({ status: 'FILTERED' })).toEqual([])
    const lost = presentStages({ status: 'LOST', closedFromStatus: 'CONTACTED' })
    expect(lost.find((stage) => stage.status === 'DISCOVERY').state).toBe('lost')
    expect(lost.find((stage) => stage.status === 'NEW').state).toBe('done')
    expect(lost.find((stage) => stage.status === 'WON').state).toBe('upcoming')
  })
})

describe('nextAction', () => {
  it('gives each open stage one primary move', () => {
    expect(nextAction({ status: 'NEW', phoneE164: '+972501111111' })).toMatchObject({
      id: 'call',
      href: 'tel:+972501111111',
    })
    expect(nextAction({ status: 'CONTACTED' }).id).toBe('openProposal')
    expect(nextAction({ status: 'PROPOSAL_SENT' }).label).toBe('העבר למשא ומתן')
    expect(nextAction({ status: 'NEGOTIATION' }).id).toBe('shareSignLink')
    expect(nextAction({ status: 'CONTRACT_SIGNED' }).id).toBe('confirmPayment')
    expect(nextAction({ status: 'WON' })).toMatchObject({ id: 'openProject', label: 'פתח פרויקט' })
    expect(nextAction({ status: 'WON' }).to).toBeUndefined()
    expect(nextAction({ status: 'CLOSED_LOST', survey: { sentAt: '2026-11-16' } })).toBeNull()
    expect(nextAction({ status: 'FILTERED' }).id).toBe('restore')
  })
})
