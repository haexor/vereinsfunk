import type { DataSubjectRequest, RetentionDeletion } from '@vereinsfunk/contracts'
import { describe, expect, it } from 'vitest'
import { dueState, isOpen, nextStep, openFirst, retentionDue } from './privacy'

const request = (values: Partial<DataSubjectRequest>) => ({
  id: 'r1', kind: 'access', status: 'open', directoryPersonId: 'p1', dueAt: '2027-03-20', extendedUntil: null, ...values,
}) as DataSubjectRequest

describe('dueState', () => {
  it('zaehlt die Tage bis zur Antwort in Kalendertagen', () => {
    expect(dueState(request({}), '2027-03-10')).toEqual({ text: 'noch 10 Tage', isUrgent: false })
    expect(dueState(request({}), '2027-03-19')).toEqual({ text: 'noch 1 Tag', isUrgent: true })
    expect(dueState(request({}), '2027-03-20')).toEqual({ text: 'heute fällig', isUrgent: true })
    expect(dueState(request({}), '2027-03-22')).toEqual({ text: 'seit 2 Tagen überfällig', isUrgent: true })
  })

  it('nimmt die verlaengerte Frist', () => {
    expect(dueState(request({ extendedUntil: '2027-05-20' }), '2027-03-10').text).toBe('noch 71 Tage')
  })

  it('nennt bei erledigten Anfragen das Ergebnis statt einer Frist', () => {
    expect(dueState(request({ status: 'completed' }), '2027-04-01')).toEqual({ text: 'Erledigt', isUrgent: false })
    expect(dueState(request({ status: 'rejected' }), '2027-04-01').text).toBe('Abgelehnt')
    expect(isOpen(request({ status: 'in_progress' }))).toBe(true)
    expect(isOpen(request({ status: 'partially_completed' }))).toBe(false)
  })

  it('stellt offene Anfragen nach Frist nach oben', () => {
    const list = [request({ id: 'done', status: 'completed', dueAt: '2027-01-01' }), request({ id: 'late', dueAt: '2027-04-01' }), request({ id: 'soon' })]
    expect(openFirst(list).map((item) => item.id)).toEqual(['soon', 'late', 'done'])
  })
})

describe('nextStep', () => {
  it('bietet Auskunft und Datenmitnahme die Datei an', () => {
    expect(nextStep(request({})).action).toBe('export')
    expect(nextStep(request({ kind: 'portability' })).action).toBe('export')
  })

  it('bietet bei einer Loeschung das Loeschen an', () => {
    expect(nextStep(request({ kind: 'deletion' })).action).toBe('erase')
  })

  it('verspricht ohne verknuepfte Person weder Datei noch Loeschen', () => {
    expect(nextStep(request({ directoryPersonId: null })).action).toBe('manual')
    expect(nextStep(request({ kind: 'deletion', directoryPersonId: null })).action).toBe('manual')
  })

  it('fuehrt Berichtigung und Widerspruch zur Person', () => {
    expect(nextStep(request({ kind: 'rectification' })).action).toBe('manual')
    expect(nextStep(request({ kind: 'objection' })).action).toBe('manual')
  })
})

describe('retentionDue', () => {
  const result = (ruleKey: RetentionDeletion['ruleKey'], entityCount: number) => ({ ruleKey, entityType: 'x', entityCount, cutoffDate: '2027-01-05' }) as RetentionDeletion

  it('nennt nur, was wirklich faellig ist, in Alltagssprache', () => {
    expect(retentionDue([result('raw_media', 3), result('audit_events', 0)])).toEqual([{ label: 'Hochgeladene Fotos und Videos', count: 3, cutoffDate: '2027-01-05' }])
  })
})
