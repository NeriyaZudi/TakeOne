import { describe, expect, it, vi } from 'vitest'

vi.mock('./firebase', () => ({ db: {}, functions: {} }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => vi.fn() }))

const { reanalysisErrorMessage, reanalysisMessage } = await import('./leadService')

describe('reanalysisMessage', () => {
  it('lists the fields the AI updated', () => {
    expect(
      reanalysisMessage({
        analyzedMessages: 3,
        isLead: true,
        status: 'NEW',
        changedFields: ['eventDate', 'eventType', 'notes'],
      }),
    ).toBe('Analyzed 3 messages. Updated event date, event type and notes.')
  })

  it('says so when nothing changed', () => {
    expect(
      reanalysisMessage({ analyzedMessages: 1, isLead: true, status: 'NEW', changedFields: [] }),
    ).toBe('Analyzed 1 message. No new details found.')
  })

  it('explains a move to Filtered', () => {
    expect(
      reanalysisMessage({ analyzedMessages: 2, isLead: false, status: 'FILTERED', changedFields: [] }),
    ).toMatch(/moved it to Filtered/)
  })
})

describe('reanalysisErrorMessage', () => {
  it('shows server explanations for expected failures', () => {
    expect(
      reanalysisErrorMessage({
        code: 'functions/failed-precondition',
        message: 'This lead has no text messages to analyze.',
      }),
    ).toBe('This lead has no text messages to analyze.')
  })

  it('hides unexpected error details', () => {
    expect(reanalysisErrorMessage(new Error('socket hang up'))).toBe(
      'Could not re-analyze this lead. Please try again.',
    )
  })
})
