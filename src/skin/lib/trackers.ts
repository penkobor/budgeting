/**
 * Configurable tracking. Everything the user tracks — routines included — is a
 * row in skin_trackers with a `kind` and a jsonb `config`; every day's value is
 * one row in skin_tracker_events ("entry"). This module parses configs at the
 * boundary, answers "is it due today", edits routine ticks and computes the
 * weekly aggregates the Progress chart overlays. Pure and unit-tested.
 */
import { format, parseISO } from 'date-fns'
import type { Json, SkinTracker, SkinTrackerEvent } from '@/lib/db.types'
import { dayOf, daysBetween, fmtNum, isoWeekday, pluralRu, shiftISO, weekStartISO, type ISODate } from './dates'

// ── Schedules ────────────────────────────────────────────────────────────

export type Schedule =
  | { type: 'daily' }
  /** ISO weekdays, 1 = Monday … 7 = Sunday */
  | { type: 'weekdays'; days: number[] }
  /** every n days, counted from an anchor day (in both directions) */
  | { type: 'every'; n: number; from: ISODate }

export const DAILY: Schedule = { type: 'daily' }
export const WEEKDAY_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'] as const

export function isDue(s: Schedule, day: ISODate): boolean {
  switch (s.type) {
    case 'daily':
      return true
    case 'weekdays':
      return s.days.includes(isoWeekday(day))
    case 'every': {
      const k = daysBetween(s.from, day)
      return ((k % s.n) + s.n) % s.n === 0
    }
  }
}

export function scheduleLabel(s: Schedule): string {
  if (s.type === 'daily') return 'каждый день'
  if (s.type === 'weekdays') {
    const d = [...s.days].sort((a, b) => a - b)
    if (d.length === 0) return 'никогда'
    if (d.length === 7) return 'каждый день'
    if (d.join() === '1,2,3,4,5') return 'по будням'
    if (d.join() === '6,7') return 'по выходным'
    return d.map((x) => WEEKDAY_SHORT[x - 1]).join(', ')
  }
  if (s.n === 1) return 'каждый день'
  if (s.n === 2) return 'через день'
  if (s.n === 7) return 'раз в неделю'
  return `каждые ${s.n} ${pluralRu(s.n, ['день', 'дня', 'дней'])}`
}

/** Moves an `every` anchor to the latest due day ≤ today, so stored dates stay readable. */
export function normalizeSchedule(s: Schedule, today: ISODate): Schedule {
  if (s.type !== 'every') return s
  const k = ((daysBetween(today, s.from) % s.n) + s.n) % s.n
  return { ...s, from: shiftISO(today, k === 0 ? 0 : k - s.n) }
}

// ── Kinds and configs ────────────────────────────────────────────────────

export const KINDS = ['routine', 'check', 'number', 'scale', 'choice', 'last_time'] as const
export type TrackerKind = (typeof KINDS)[number]

export const KIND_META: Record<TrackerKind, { label: string; hint: string; example: string }> = {
  routine: { label: 'Рутина', hint: 'Шаги по расписанию, отмечаются одним тапом', example: 'Утро, вечер, бритьё' },
  check: { label: 'Да / нет', hint: 'Было это сегодня или нет', example: 'SPF, сильно потел' },
  number: { label: 'Число', hint: 'Сколько: с единицей и целью', example: 'Сон 7,5 ч, вода' },
  scale: { label: 'Шкала 1–5', hint: 'Оценка по ощущениям', example: 'Стресс, кожа в целом' },
  choice: { label: 'Выбор', hint: 'Отметить пункты из своего списка', example: 'Раздражение, еда' },
  last_time: { label: 'Последний раз', hint: 'Когда делал, с напоминанием', example: 'Наволочка, лезвие' },
}

export interface Step {
  id: string
  name: string
  /** null → whenever the routine runs */
  schedule: Schedule | null
}
export interface Option {
  id: string
  label: string
}
export interface RoutineConfig {
  schedule: Schedule
  steps: Step[]
}
export interface NumberConfig {
  unit: string
  step: number
  target: number | null
}
export interface ScaleConfig {
  low: string
  high: string
}
export interface ChoiceConfig {
  options: Option[]
}
export interface LastTimeConfig {
  /** button label, e.g. «Поменял» */
  action: string
}
export type CheckConfig = Record<string, never>

export interface ConfigByKind {
  routine: RoutineConfig
  check: CheckConfig
  number: NumberConfig
  scale: ScaleConfig
  choice: ChoiceConfig
  last_time: LastTimeConfig
}

type Base = Omit<SkinTracker, 'kind' | 'config'>
export type TrackerOf<K extends TrackerKind> = Base & { kind: K; cfg: ConfigByKind[K] }
export type Tracker = { [K in TrackerKind]: TrackerOf<K> }[TrackerKind]

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/

export function parseSchedule(v: unknown): Schedule | null {
  if (!isObj(v)) return null
  if (v.type === 'daily') return { type: 'daily' }
  if (v.type === 'weekdays' && Array.isArray(v.days)) {
    const days = [...new Set(v.days.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 7))]
    return { type: 'weekdays', days: days.sort((a, b) => a - b) }
  }
  if (v.type === 'every') {
    const n = num(v.n)
    const from = str(v.from)
    if (n != null && Number.isInteger(n) && n >= 1 && n <= 365 && ISO_RE.test(from)) return { type: 'every', n, from }
  }
  return null
}

/** Items with a stable id and a non-empty text; duplicates and junk are dropped. */
function parseIdList<T>(v: unknown, textKey: 'name' | 'label', build: (id: string, text: string, raw: Record<string, unknown>) => T): T[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  const out: T[] = []
  for (const raw of v) {
    if (!isObj(raw)) continue
    const id = str(raw.id)
    const text = str(raw[textKey])
    if (!id || !text || seen.has(id)) continue
    seen.add(id)
    out.push(build(id, text, raw))
  }
  return out
}

export function parseConfig<K extends TrackerKind>(kind: K, raw: unknown): ConfigByKind[K]
export function parseConfig(kind: TrackerKind, raw: unknown): ConfigByKind[TrackerKind] {
  const c = isObj(raw) ? raw : {}
  switch (kind) {
    case 'routine':
      return {
        schedule: parseSchedule(c.schedule) ?? DAILY,
        steps: parseIdList(c.steps, 'name', (id, name, r) => ({ id, name, schedule: parseSchedule(r.schedule) })),
      }
    case 'number': {
      const step = num(c.step)
      const target = num(c.target)
      return { unit: str(c.unit), step: step && step > 0 ? step : 1, target: target != null && target > 0 ? target : null }
    }
    case 'scale':
      return { low: str(c.low), high: str(c.high) }
    case 'choice':
      return { options: parseIdList(c.options, 'label', (id, label) => ({ id, label })) }
    case 'last_time':
      return { action: str(c.action) || 'Отметить' }
    case 'check':
      return {}
  }
}

export const parseKind = (v: unknown): TrackerKind =>
  (KINDS as readonly unknown[]).includes(v) ? (v as TrackerKind) : 'last_time'

export function parseTracker(row: SkinTracker): Tracker {
  const { kind: rawKind, config, ...rest } = row
  const kind = parseKind(rawKind)
  return { ...rest, kind, cfg: parseConfig(kind, config) } as Tracker
}

export const toJson = (cfg: ConfigByKind[TrackerKind]): Json => cfg as unknown as Json

export const isKind =
  <K extends TrackerKind>(kind: K) =>
  (t: Tracker): t is Extract<Tracker, { kind: K }> =>
    t.kind === kind

/** Short random id for steps and options (unique within one tracker). */
export const newId = (): string => Math.random().toString(36).slice(2, 10)

// ── Entries ──────────────────────────────────────────────────────────────

export type Entry = Pick<SkinTrackerEvent, 'tracker_id' | 'done_on' | 'value' | 'items'>
export type EntryValue = Pick<Entry, 'value' | 'items'>

export const entryKey = (trackerId: string, day: ISODate) => `${trackerId}|${day}`
export const indexEntries = (entries: readonly Entry[]) => new Map(entries.map((e) => [entryKey(e.tracker_id, e.done_on), e]))

/** Routine and yes/no trackers: value 1 means done. */
export const isDone = (e: EntryValue | null | undefined): boolean => (e?.value ?? 0) >= 1

// ── Routines ─────────────────────────────────────────────────────────────

export const stepsDue = (cfg: RoutineConfig, day: ISODate): Step[] =>
  cfg.steps.filter((s) => !s.schedule || isDue(s.schedule, day))

/** Step ids shown as ticked. A routine ticked as a whole counts all its steps due that day. */
export function tickedSteps(cfg: RoutineConfig, day: ISODate, e: EntryValue | null | undefined): Set<string> {
  if (!e) return new Set()
  if (isDone(e) && e.items.length === 0) return new Set(stepsDue(cfg, day).map((s) => s.id))
  return new Set(e.items)
}

/** Tick or untick the whole routine. null → remove the entry. */
export const tickRoutine = (cfg: RoutineConfig, day: ISODate, done: boolean): EntryValue | null =>
  done ? { value: 1, items: stepsDue(cfg, day).map((s) => s.id) } : null

/** Toggle one step; the routine is done once every step due that day is ticked. */
export function toggleStep(cfg: RoutineConfig, day: ISODate, e: EntryValue | null | undefined, stepId: string): EntryValue | null {
  const due = stepsDue(cfg, day).map((s) => s.id)
  const ticked = tickedSteps(cfg, day, e)
  if (ticked.has(stepId)) ticked.delete(stepId)
  else ticked.add(stepId)
  const known = new Set(cfg.steps.map((s) => s.id))
  const items = [...ticked].filter((id) => known.has(id))
  if (items.length === 0) return null
  return { value: due.length > 0 && due.every((id) => ticked.has(id)) ? 1 : 0, items }
}

/** First day a tracker counts for: its creation day, or an earlier back-filled entry. */
export function activeSince(t: Pick<Tracker, 'id' | 'created_at'>, entries: readonly Entry[]): ISODate {
  let since = dayOf(t.created_at)
  for (const e of entries) if (e.tracker_id === t.id && e.done_on < since) since = e.done_on
  return since
}

/** Routines due on `day` that already existed then (or were back-filled for it). */
function routinesDueOn(routines: readonly TrackerOf<'routine'>[], since: Map<string, ISODate>, day: ISODate) {
  return routines.filter((r) => isDue(r.cfg.schedule, day) && day >= (since.get(r.id) ?? day))
}

/**
 * Consecutive days on which every due routine was done, ending today — or
 * yesterday while today is still in progress. Days with nothing due neither
 * break nor extend the streak.
 */
export function routineStreak(routines: readonly TrackerOf<'routine'>[], entries: readonly Entry[], today: ISODate, maxDays = 400): number {
  const active = routines.filter((r) => !r.archived)
  if (!active.length) return 0
  const idx = indexEntries(entries)
  const since = new Map(active.map((r) => [r.id, activeSince(r, entries)]))
  const earliest = [...since.values()].sort()[0]
  const allDone = (day: ISODate): boolean | null => {
    const due = routinesDueOn(active, since, day)
    return due.length === 0 ? null : due.every((r) => isDone(idx.get(entryKey(r.id, day))))
  }
  let streak = allDone(today) === true ? 1 : 0
  for (let i = 1, day = shiftISO(today, -1); i <= maxDays && day >= earliest; i++, day = shiftISO(day, -1)) {
    const done = allDone(day)
    if (done === false) break
    if (done) streak++
  }
  return streak
}

/** Due and done routine-days across all routines in [from, to] (inclusive). */
export function routineAdherence(
  routines: readonly TrackerOf<'routine'>[],
  entries: readonly Entry[],
  from: ISODate,
  to: ISODate,
): { due: number; done: number } {
  const idx = indexEntries(entries)
  const since = new Map(routines.map((r) => [r.id, activeSince(r, entries)]))
  let due = 0
  let done = 0
  for (let day = from; day <= to; day = shiftISO(day, 1)) {
    for (const r of routinesDueOn(routines, since, day)) {
      due++
      if (isDone(idx.get(entryKey(r.id, day)))) done++
    }
  }
  return { due, done }
}

// ── Last time ────────────────────────────────────────────────────────────

/** Newest entry day per tracker. */
export function lastDoneByTracker(entries: readonly Entry[]): Map<string, ISODate> {
  const out = new Map<string, ISODate>()
  for (const e of entries) {
    const cur = out.get(e.tracker_id)
    if (!cur || e.done_on > cur) out.set(e.tracker_id, e.done_on)
  }
  return out
}

// ── Weekly aggregates (Progress overlay) ─────────────────────────────────

export interface TrackerWeek {
  weekStart: ISODate
  label: string
  value: number | null
}

const round1 = (v: number) => Math.round(v * 10) / 10

/**
 * One value per week for the last `weeks` weeks:
 * routine — % of due days done; yes/no and choice — % of days with a mark;
 * number and scale — average of logged days; last time — how many times.
 * Weeks before the tracker existed are null.
 */
export function trackerWeekly(t: Tracker, entries: readonly Entry[], today: ISODate, weeks: number): TrackerWeek[] {
  const own = entries.filter((e) => e.tracker_id === t.id)
  const idx = indexEntries(own)
  const since = activeSince(t, own)
  const thisWeek = weekStartISO(today)
  const out: TrackerWeek[] = []

  for (let i = weeks - 1; i >= 0; i--) {
    const ws = shiftISO(thisWeek, -7 * i)
    const days: ISODate[] = []
    for (let d = 0; d < 7; d++) {
      const day = shiftISO(ws, d)
      if (day >= since && day <= today) days.push(day)
    }
    const at = (day: ISODate) => idx.get(entryKey(t.id, day))
    const pct = (hit: number, of: number) => (of ? Math.round((hit / of) * 100) : null)
    let value: number | null = null
    if (days.length) {
      switch (t.kind) {
        case 'routine': {
          const due = days.filter((d) => isDue(t.cfg.schedule, d))
          value = pct(due.filter((d) => isDone(at(d))).length, due.length)
          break
        }
        case 'check':
          value = pct(days.filter((d) => isDone(at(d))).length, days.length)
          break
        case 'choice':
          value = pct(days.filter((d) => (at(d)?.items.length ?? 0) > 0).length, days.length)
          break
        case 'number':
        case 'scale': {
          const vals = days.map((d) => at(d)?.value).filter((v): v is number => v != null)
          value = vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null
          break
        }
        case 'last_time':
          value = days.filter((d) => at(d)).length
          break
      }
    }
    out.push({ weekStart: ws, label: format(parseISO(ws), 'd.MM'), value })
  }
  return out
}

/** How a weekly value reads in the chart tooltip. */
export function formatWeekValue(t: Tracker, v: number): string {
  switch (t.kind) {
    case 'routine':
    case 'check':
    case 'choice':
      return `${v}% дней`
    case 'number':
      return `${fmtNum(v)}${t.cfg.unit ? ` ${t.cfg.unit}` : ''} в среднем`
    case 'scale':
      return `${fmtNum(v)} из 5`
    case 'last_time':
      return `${v} ${pluralRu(v, ['раз', 'раза', 'раз'])}`
  }
}

/** One-line description in the settings list (kind label + what is specific to this tracker). */
export function trackerSummary(t: Tracker): string {
  const days = (n: number) => `${n} ${pluralRu(n, ['день', 'дня', 'дней'])}`
  switch (t.kind) {
    case 'routine': {
      const n = t.cfg.steps.length
      return `${scheduleLabel(t.cfg.schedule)}${n ? ` · ${n} ${pluralRu(n, ['шаг', 'шага', 'шагов'])}` : ''}`
    }
    case 'check':
      return KIND_META.check.label
    case 'number':
      return [KIND_META.number.label, t.cfg.unit, t.cfg.target != null && `цель ${fmtNum(t.cfg.target)}`].filter(Boolean).join(' · ')
    case 'scale':
      return [KIND_META.scale.label, t.cfg.low && t.cfg.high && `${t.cfg.low} → ${t.cfg.high}`].filter(Boolean).join(' · ')
    case 'choice': {
      const n = t.cfg.options.length
      return `${KIND_META.choice.label} · ${n} ${pluralRu(n, ['вариант', 'варианта', 'вариантов'])}`
    }
    case 'last_time':
      return t.interval_days ? `раз в ${days(t.interval_days)}` : 'без напоминания'
  }
}
