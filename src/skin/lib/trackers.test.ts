import { describe, expect, it } from 'vitest'
import type { SkinTracker } from '@/lib/db.types'
import {
  formatWeekValue,
  isDue,
  lastDoneByTracker,
  normalizeSchedule,
  parseConfig,
  parseTracker,
  routineStreak,
  scheduleLabel,
  tickRoutine,
  tickedSteps,
  toggleStep,
  trackerSummary,
  trackerWeekly,
  type Entry,
  type RoutineConfig,
  type TrackerOf,
} from './trackers'
import { ALL_TEMPLATES, fromTemplate, templateConfig } from './templates'

const row = (over: Partial<SkinTracker>): SkinTracker => ({
  id: 't',
  user_id: 'u',
  name: 'T',
  emoji: null,
  interval_days: null,
  details: null,
  sort_order: 0,
  archived: false,
  created_at: '2026-11-01T09:00:00',
  kind: 'check',
  config: {},
  ...over,
})

const routine = (id: string, cfg: Partial<RoutineConfig> = {}, created = '2026-11-01'): TrackerOf<'routine'> =>
  parseTracker(row({ id, kind: 'routine', created_at: `${created}T09:00:00`, config: { schedule: { type: 'daily' }, steps: [], ...cfg } as never })) as TrackerOf<'routine'>

const e = (tracker_id: string, done_on: string, value: number | null = 1, items: string[] = []): Entry => ({ tracker_id, done_on, value, items })

describe('schedules', () => {
  // 2026-11-23 is a Monday
  it('weekdays use ISO numbering', () => {
    expect(isDue({ type: 'weekdays', days: [1, 4] }, '2026-11-23')).toBe(true)
    expect(isDue({ type: 'weekdays', days: [1, 4] }, '2026-11-24')).toBe(false)
    expect(isDue({ type: 'weekdays', days: [7] }, '2026-11-29')).toBe(true)
  })
  it('every n days cycles from the anchor in both directions', () => {
    const s = { type: 'every', n: 4, from: '2026-11-25' } as const
    expect(['2026-11-21', '2026-11-25', '2026-11-29'].map((d) => isDue(s, d))).toEqual([true, true, true])
    expect(['2026-11-22', '2026-11-26', '2026-11-28'].map((d) => isDue(s, d))).toEqual([false, false, false])
  })
  it('normalizing keeps the cycle and moves the anchor to the latest due day', () => {
    const s = { type: 'every', n: 4, from: '2026-12-02' } as const // due 24.11, 28.11, 02.12…
    const n = normalizeSchedule(s, '2026-11-30')
    expect(n).toEqual({ type: 'every', n: 4, from: '2026-11-28' })
    for (const d of ['2026-11-24', '2026-11-25', '2026-11-28', '2026-12-02', '2026-12-03']) expect(isDue(n, d)).toBe(isDue(s, d))
    expect(normalizeSchedule({ type: 'every', n: 3, from: '2026-11-30' }, '2026-11-30')).toEqual({ type: 'every', n: 3, from: '2026-11-30' })
  })
  it('reads naturally', () => {
    expect(scheduleLabel({ type: 'daily' })).toBe('каждый день')
    expect(scheduleLabel({ type: 'weekdays', days: [5, 1, 2, 3, 4] })).toBe('по будням')
    expect(scheduleLabel({ type: 'weekdays', days: [6, 7] })).toBe('по выходным')
    expect(scheduleLabel({ type: 'weekdays', days: [1, 4] })).toBe('пн, чт')
    expect(scheduleLabel({ type: 'every', n: 2, from: '2026-11-01' })).toBe('через день')
    expect(scheduleLabel({ type: 'every', n: 3, from: '2026-11-01' })).toBe('каждые 3 дня')
    expect(scheduleLabel({ type: 'every', n: 5, from: '2026-11-01' })).toBe('каждые 5 дней')
  })
})

describe('parseConfig', () => {
  it('survives malformed configs', () => {
    expect(parseConfig('routine', null)).toEqual({ schedule: { type: 'daily' }, steps: [] })
    expect(parseConfig('routine', { schedule: { type: 'every', n: 0, from: 'x' }, steps: [{ id: 'a' }, 'junk', { id: 'b', name: ' Крем ' }] })).toEqual({
      schedule: { type: 'daily' },
      steps: [{ id: 'b', name: 'Крем', schedule: null }],
    })
    expect(parseConfig('number', { step: -1, target: 'x' })).toEqual({ unit: '', step: 1, target: null })
    expect(parseConfig('choice', { options: [{ id: 'a', label: 'A' }, { id: 'a', label: 'dup' }] })).toEqual({ options: [{ id: 'a', label: 'A' }] })
    expect(parseConfig('last_time', 42)).toEqual({ action: 'Отметить' })
  })
  it('falls back to last_time for an unknown kind', () => {
    expect(parseTracker(row({ kind: 'mystery', config: [] as never })).kind).toBe('last_time')
  })
  it('dedupes and sorts weekdays', () => {
    expect(parseConfig('routine', { schedule: { type: 'weekdays', days: [4, 1, 4, 9] } }).schedule).toEqual({ type: 'weekdays', days: [1, 4] })
  })
})

describe('routine ticks', () => {
  // acid on 25th, retinoid on 26th, cleanse every evening
  const cfg: RoutineConfig = {
    schedule: { type: 'daily' },
    steps: [
      { id: 'clean', name: 'Умывание', schedule: null },
      { id: 'acid', name: 'Кислота', schedule: { type: 'every', n: 4, from: '2026-11-25' } },
      { id: 'reti', name: 'Ретиноид', schedule: { type: 'every', n: 4, from: '2026-11-26' } },
    ],
  }
  it('tick all records the steps due that day', () => {
    expect(tickRoutine(cfg, '2026-11-25', true)).toEqual({ value: 1, items: ['clean', 'acid'] })
    expect(tickRoutine(cfg, '2026-11-25', false)).toBeNull()
  })
  it('is done only when every due step is ticked', () => {
    const one = toggleStep(cfg, '2026-11-26', null, 'clean')
    expect(one).toEqual({ value: 0, items: ['clean'] })
    expect(toggleStep(cfg, '2026-11-26', one, 'reti')).toEqual({ value: 1, items: ['clean', 'reti'] })
  })
  it('unticking a step of a whole-ticked routine keeps the others', () => {
    const whole = { value: 1, items: [] }
    expect([...tickedSteps(cfg, '2026-11-27', whole)]).toEqual(['clean'])
    expect(toggleStep(cfg, '2026-11-25', whole, 'acid')).toEqual({ value: 0, items: ['clean'] })
    expect(toggleStep(cfg, '2026-11-27', whole, 'clean')).toBeNull()
  })
})

describe('routineStreak', () => {
  it('counts back from today when today is done', () => {
    const r = routine('r')
    expect(routineStreak([r], [e('r', '2026-11-27'), e('r', '2026-11-28'), e('r', '2026-11-29')], '2026-11-29')).toBe(3)
  })
  it('does not break while today is in progress', () => {
    const a = routine('a')
    const b = routine('b')
    const entries = [e('a', '2026-11-28'), e('b', '2026-11-28'), e('a', '2026-11-29')]
    expect(routineStreak([a, b], entries, '2026-11-29')).toBe(1)
  })
  it('skips days when nothing is due', () => {
    // Mon/Thu routine: done 19th (Thu), 23rd (Mon), 26th (Thu); today Sun 29th
    const r = routine('r', { schedule: { type: 'weekdays', days: [1, 4] } })
    expect(routineStreak([r], [e('r', '2026-11-19'), e('r', '2026-11-23'), e('r', '2026-11-26')], '2026-11-29')).toBe(3)
  })
  it('stops at a missed due day and ignores days before the routine existed', () => {
    const r = routine('r', {}, '2026-11-27')
    expect(routineStreak([r], [e('r', '2026-11-27'), e('r', '2026-11-28')], '2026-11-29')).toBe(2)
    expect(routineStreak([r], [e('r', '2026-11-28')], '2026-11-29')).toBe(1)
  })
  it('partial step ticks do not count as done', () => {
    const r = routine('r')
    expect(routineStreak([r], [e('r', '2026-11-28', 0, ['x'])], '2026-11-29')).toBe(0)
  })
})

describe('trackerWeekly', () => {
  const today = '2026-11-25' // Wednesday; tracker created Mon 2026-11-16
  const t = (kind: SkinTracker['kind'], config: object = {}) => parseTracker(row({ kind, config: config as never, created_at: '2026-11-16T09:00:00' }))
  it('percent of days for yes/no', () => {
    const w = trackerWeekly(t('check'), [e('t', '2026-11-16'), e('t', '2026-11-23'), e('t', '2026-11-24')], today, 3)
    expect(w.map((x) => x.value)).toEqual([null, 14, 67])
  })
  it('average for numbers and scales, null for weeks without data', () => {
    const w = trackerWeekly(t('number'), [e('t', '2026-11-23', 7), e('t', '2026-11-24', 8.5)], today, 2)
    expect(w.map((x) => x.value)).toEqual([null, 7.8])
  })
  it('percent of days with any choice', () => {
    const w = trackerWeekly(t('choice'), [e('t', '2026-11-23', null, ['a', 'b']), e('t', '2026-11-24', null, [])], today, 1)
    expect(w[0].value).toBe(33)
  })
  it('count for last time', () => {
    expect(trackerWeekly(t('last_time'), [e('t', '2026-11-23', null)], today, 1)[0].value).toBe(1)
  })
  it('routine percent counts only due days', () => {
    const r = parseTracker(row({ kind: 'routine', created_at: '2026-11-16T09:00:00', config: { schedule: { type: 'weekdays', days: [1, 3] } } }))
    expect(trackerWeekly(r, [e('t', '2026-11-23')], today, 1)[0].value).toBe(50)
  })
  it('formats per kind', () => {
    expect(formatWeekValue(t('number', { unit: 'ч' }), 7.5)).toBe('7,5 ч в среднем')
    expect(formatWeekValue(t('last_time'), 2)).toBe('2 раза')
  })
})

describe('lastDoneByTracker', () => {
  it('picks the newest day per tracker regardless of order', () => {
    const m = lastDoneByTracker([e('a', '2026-01-05'), e('a', '2026-11-01'), e('b', '2025-12-31')])
    expect(m.get('a')).toBe('2026-11-01')
    expect(m.get('b')).toBe('2025-12-31')
  })
})

describe('templates', () => {
  it('every template produces a config that parses back unchanged', () => {
    for (const tpl of ALL_TEMPLATES) {
      const cfg = templateConfig(tpl, '2026-11-29')
      expect(parseConfig(tpl.kind, JSON.parse(JSON.stringify(cfg)))).toEqual(cfg)
    }
  })
  it('anchors skin-cycling steps to the day they are added', () => {
    const cycling = ALL_TEMPLATES.find((t) => t.key === 'cycling')!
    const r = parseTracker(row({ ...fromTemplate(cycling, '2026-11-29', 0), kind: 'routine' } as SkinTracker)) as TrackerOf<'routine'>
    const acid = r.cfg.steps.find((s) => s.name === 'Кислота')!
    expect(acid.schedule).toEqual({ type: 'every', n: 4, from: '2026-11-29' })
    expect(trackerSummary(r)).toBe('каждый день · 4 шага')
  })
  it('template keys are unique', () => {
    expect(new Set(ALL_TEMPLATES.map((t) => t.key)).size).toBe(ALL_TEMPLATES.length)
  })
})
