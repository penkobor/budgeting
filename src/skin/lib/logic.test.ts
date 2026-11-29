import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ZONES,
  changeMarkers,
  checkDue,
  isTreatmentActive,
  isTreatmentCurrent,
  parseZones,
  pluralRu,
  relativeDaysRu,
  trackerStatus,
  treatmentProgress,
  weekStartISO,
  weeklySeries,
  zoneLabel,
} from './logic'
import type { TrackerOf } from './trackers'

const log = (day: string, applied: string[] = []) => ({ day, applied_treatment_ids: applied })

const routine = (id: string, created: string): TrackerOf<'routine'> => ({
  id,
  user_id: 'u',
  name: id,
  emoji: null,
  interval_days: null,
  details: null,
  sort_order: 0,
  archived: false,
  created_at: `${created}T08:00:00`,
  kind: 'routine',
  cfg: { schedule: { type: 'daily' }, steps: [] },
})
const done = (tracker_id: string, done_on: string) => ({ tracker_id, done_on, value: 1, items: [] })

describe('pluralRu / relativeDaysRu', () => {
  it('picks Russian plural forms', () => {
    const f = ['день', 'дня', 'дней'] as const
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => pluralRu(n, f))).toEqual([
      'день', 'дня', 'дней', 'дней', 'дней', 'день', 'дня', 'дней', 'дней',
    ])
  })
  it('names recent days', () => {
    expect(relativeDaysRu(0)).toBe('сегодня')
    expect(relativeDaysRu(1)).toBe('вчера')
    expect(relativeDaysRu(5)).toBe('5 дней назад')
    expect(relativeDaysRu(22)).toBe('22 дня назад')
  })
})

describe('trackerStatus', () => {
  it('is overdue after the interval', () => {
    expect(trackerStatus('2026-11-20', 7, '2026-11-29')).toEqual({ daysAgo: 9, overdue: true, dueIn: -2 })
  })
  it('is fine within the interval', () => {
    expect(trackerStatus('2026-11-28', 3, '2026-11-29')).toEqual({ daysAgo: 1, overdue: false, dueIn: 2 })
  })
  it('never overdue without an interval', () => {
    expect(trackerStatus('2026-01-01', null, '2026-11-29').overdue).toBe(false)
  })
  it('never done + interval → overdue', () => {
    expect(trackerStatus(null, 7, '2026-11-29')).toEqual({ daysAgo: null, overdue: true, dueIn: null })
  })
})

describe('treatmentProgress', () => {
  it('starts at week 1', () => {
    expect(treatmentProgress('2026-11-29', '2026-11-29')).toMatchObject({ week: 1, phase: 'early' })
  })
  it('enters the first-changes window at week 6', () => {
    expect(treatmentProgress('2026-10-01', '2026-11-05')).toMatchObject({ week: 6, phase: 'first-changes' })
  })
  it('asks to evaluate at week 12', () => {
    const p = treatmentProgress('2026-09-01', '2026-11-24')
    expect(p.week).toBe(13)
    expect(p.phase).toBe('evaluate')
    expect(p.fraction).toBe(1)
  })
})

describe('isTreatmentActive / isTreatmentCurrent', () => {
  const ended = { started_on: '2026-11-01', ended_on: '2026-11-29' }
  it('a treatment finished today still counts for today’s adherence', () => {
    expect(isTreatmentActive(ended, '2026-11-29')).toBe(true)
    expect(isTreatmentActive(ended, '2026-11-30')).toBe(false)
  })
  it('a treatment finished today is no longer current', () => {
    expect(isTreatmentCurrent(ended, '2026-11-29')).toBe(false)
    expect(isTreatmentCurrent({ started_on: '2026-11-01', ended_on: null }, '2026-11-29')).toBe(true)
  })
})

describe('checkDue', () => {
  it('is due when never checked', () => expect(checkDue(null, '2026-11-29')).toEqual({ due: true, daysAgo: null }))
  it('is due after 7 days', () => expect(checkDue('2026-11-22', '2026-11-29').due).toBe(true))
  it('is not due after 6 days', () => expect(checkDue('2026-11-23', '2026-11-29').due).toBe(false))
  it('respects a custom interval', () => expect(checkDue('2026-11-26', '2026-11-29', 3).due).toBe(true))
})

describe('zones', () => {
  it('falls back to defaults for malformed settings', () => {
    expect(parseZones(null)).toBe(DEFAULT_ZONES)
    expect(parseZones([{ id: '', label: 'x' }, 'junk'])).toBe(DEFAULT_ZONES)
  })
  it('keeps custom zones and resolves labels by id', () => {
    const zones = parseZones([{ id: 'z1', label: 'Висок' }, { id: 'z1', label: 'dup' }])
    expect(zones).toEqual([{ id: 'z1', label: 'Висок' }])
    expect(zoneLabel('z1', zones)).toBe('Висок')
    expect(zoneLabel('chin', zones)).toBe('Подбородок')
    expect(zoneLabel('gone', zones)).toBe('gone')
    const withHidden = parseZones([{ id: 'z1', label: 'Висок', hidden: true }, { id: 'z2', label: 'Уши' }])
    expect(withHidden).toEqual([{ id: 'z1', label: 'Висок', hidden: true }, { id: 'z2', label: 'Уши' }])
    expect(zoneLabel('z1', withHidden)).toBe('Висок')
    expect(parseZones([{ id: 'z1', label: 'Висок', hidden: true }])).toBe(DEFAULT_ZONES)
  })
})

describe('weeklySeries', () => {
  it('builds Monday-based weeks with latest check, routine and treatment adherence', () => {
    // 2026-11-29 is a Sunday → current week starts Mon 2026-11-23
    expect(weekStartISO('2026-11-29')).toBe('2026-11-23')
    const series = weeklySeries({
      today: '2026-11-25', // Wednesday → 3 elapsed days in the current week
      weeks: 2,
      checks: [
        { checked_on: '2026-11-17', inflamed_count: 9 },
        { checked_on: '2026-11-21', inflamed_count: 7 },
        { checked_on: '2026-11-24', inflamed_count: 5 },
      ],
      logs: [log('2026-11-23', ['t1']), log('2026-11-24', ['t1']), log('2026-11-25')],
      treatments: [{ id: 't1', started_on: '2026-11-23', ended_on: null }],
      // r1 since 20 Nov (4 due days that week, none done); r2 created this week
      routines: [routine('r1', '2026-11-20'), routine('r2', '2026-11-23')],
      entries: [done('r1', '2026-11-23'), done('r2', '2026-11-23'), done('r1', '2026-11-24'), done('r2', '2026-11-25')],
    })
    expect(series).toEqual([
      { weekStart: '2026-11-16', label: '16.11', inflamed: 7, routinePct: 0, treatmentPct: null },
      { weekStart: '2026-11-23', label: '23.11', inflamed: 5, routinePct: 67, treatmentPct: 67 },
    ])
  })
  it('has no routine bar without routines', () => {
    const [p] = weeklySeries({ today: '2026-11-25', weeks: 1, checks: [], logs: [], treatments: [], routines: [], entries: [] })
    expect(p.routinePct).toBeNull()
  })
})

describe('changeMarkers', () => {
  it('lists treatment starts/ends and change notes in range, sorted', () => {
    const m = changeMarkers({
      from: '2026-11-01',
      today: '2026-11-29',
      treatments: [{ name: 'Адапален', started_on: '2026-11-10', ended_on: null }],
      notes: [
        { noted_on: '2026-11-05', body: 'Новый крем', is_change: true },
        { noted_on: '2026-11-06', body: 'Просто наблюдение', is_change: false },
        { noted_on: '2026-10-01', body: 'Давно', is_change: true },
      ],
    })
    expect(m.map((x) => [x.date, x.kind, x.label])).toEqual([
      ['2026-11-05', 'note', 'Новый крем'],
      ['2026-11-10', 'treatment-start', 'Старт: Адапален'],
    ])
    expect(m[0].weekStart).toBe('2026-11-02')
  })
})
