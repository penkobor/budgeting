/**
 * Pure logic for the skin app: dates, streaks, tracker status, treatment
 * progress and the weekly chart series. No React, no Supabase — unit-tested.
 */
import { format, parseISO } from 'date-fns'
import type { Json, SkinCheck, SkinDayLog, SkinNote, SkinTreatment } from '@/lib/db.types'
import { daysBetween, shiftISO, weekStartISO, type ISODate } from './dates'
import { routineAdherence, type Entry, type Option, type TrackerOf } from './trackers'

export type { Option }

export * from './dates'

// ── Trackers ─────────────────────────────────────────────────────────────

export interface TrackerStatus {
  /** null when never done */
  daysAgo: number | null
  overdue: boolean
  /** days until the reminder interval runs out (negative when overdue) */
  dueIn: number | null
}

export function trackerStatus(
  lastDoneOn: ISODate | null,
  intervalDays: number | null,
  today: ISODate,
): TrackerStatus {
  if (!lastDoneOn) return { daysAgo: null, overdue: intervalDays != null, dueIn: null }
  const daysAgo = Math.max(0, daysBetween(lastDoneOn, today))
  if (intervalDays == null) return { daysAgo, overdue: false, dueIn: null }
  const dueIn = intervalDays - daysAgo
  return { daysAgo, overdue: dueIn < 0, dueIn }
}

// ── Treatments ───────────────────────────────────────────────────────────

export const TREATMENT_EVAL_WEEKS = 12
export const FIRST_CHANGES_WEEKS: readonly [number, number] = [6, 8]

export type TreatmentPhase = 'early' | 'first-changes' | 'keep-going' | 'evaluate'

export interface TreatmentProgress {
  /** 1-based week number since the start (week 1 = first 7 days) */
  week: number
  phase: TreatmentPhase
  /** 0..1 of the 12-week evaluation window */
  fraction: number
}

export function treatmentProgress(startedOn: ISODate, today: ISODate): TreatmentProgress {
  const days = Math.max(0, daysBetween(startedOn, today))
  const week = Math.floor(days / 7) + 1
  const [from, to] = FIRST_CHANGES_WEEKS
  const phase: TreatmentPhase =
    week >= TREATMENT_EVAL_WEEKS ? 'evaluate' : week > to ? 'keep-going' : week >= from ? 'first-changes' : 'early'
  return { week, phase, fraction: Math.min(1, days / (TREATMENT_EVAL_WEEKS * 7)) }
}

/** Was the treatment in use on `day`? End date is inclusive — the last day still counts for adherence. */
export function isTreatmentActive(t: Pick<SkinTreatment, 'started_on' | 'ended_on'>, day: ISODate): boolean {
  return t.started_on <= day && (t.ended_on == null || t.ended_on >= day)
}

/** Is the treatment still running (not finished)? Drives the "Нанести" card and the current list in Care. */
export function isTreatmentCurrent(t: Pick<SkinTreatment, 'started_on' | 'ended_on'>, today: ISODate): boolean {
  return t.ended_on == null && t.started_on <= today
}

// ── Weekly check ─────────────────────────────────────────────────────────

export const CHECK_EVERY_DAYS = 7

export function checkDue(
  lastCheckedOn: ISODate | null,
  today: ISODate,
  everyDays: number = CHECK_EVERY_DAYS,
): { due: boolean; daysAgo: number | null } {
  if (!lastCheckedOn) return { due: true, daysAgo: null }
  const daysAgo = daysBetween(lastCheckedOn, today)
  return { due: daysAgo >= everyDays, daysAgo }
}

export const needsDermatologist = (c: Pick<SkinCheck, 'deep_nodules' | 'new_scars'>): boolean =>
  c.deep_nodules || c.new_scars

// ── Chart series ─────────────────────────────────────────────────────────

export interface WeekPoint {
  weekStart: ISODate
  label: string
  /** latest check in that week, null when none */
  inflamed: number | null
  /** % of due routine-days done that week (null: no routine was due) */
  routinePct: number | null
  /** % of elapsed days in the week with an active treatment applied (null: no active treatment) */
  treatmentPct: number | null
}

export interface ChangeMarker {
  date: ISODate
  weekStart: ISODate
  label: string
  kind: 'treatment-start' | 'treatment-end' | 'note'
}

export function weeklySeries(input: {
  today: ISODate
  weeks: number
  checks: ReadonlyArray<Pick<SkinCheck, 'checked_on' | 'inflamed_count'>>
  logs: ReadonlyArray<Pick<SkinDayLog, 'day' | 'applied_treatment_ids'>>
  treatments: ReadonlyArray<Pick<SkinTreatment, 'id' | 'started_on' | 'ended_on'>>
  routines: ReadonlyArray<TrackerOf<'routine'>>
  entries: ReadonlyArray<Entry>
}): WeekPoint[] {
  const { today, weeks, checks, logs, treatments, routines, entries } = input
  const thisWeek = weekStartISO(today)
  const logByDay = new Map(logs.map((l) => [l.day, l]))
  const points: WeekPoint[] = []

  for (let i = weeks - 1; i >= 0; i--) {
    const ws = shiftISO(thisWeek, -7 * i)
    const we = shiftISO(ws, 6)
    const latest = checks
      .filter((c) => c.checked_on >= ws && c.checked_on <= we)
      .sort((a, b) => (a.checked_on < b.checked_on ? 1 : -1))[0]

    let treatDays = 0
    let treatDone = 0
    for (let d = 0; d < 7; d++) {
      const day = shiftISO(ws, d)
      if (day > today) break
      const log = logByDay.get(day)
      const active = treatments.filter((t) => isTreatmentActive(t, day))
      if (active.length) {
        treatDays++
        if (log && active.some((t) => log.applied_treatment_ids.includes(t.id))) treatDone++
      }
    }
    const routine = ws <= today ? routineAdherence(routines, entries, ws, we < today ? we : today) : { due: 0, done: 0 }

    points.push({
      weekStart: ws,
      label: format(parseISO(ws), 'd.MM'),
      inflamed: latest ? latest.inflamed_count : null,
      routinePct: routine.due ? Math.round((routine.done / routine.due) * 100) : null,
      treatmentPct: treatDays ? Math.round((treatDone / treatDays) * 100) : null,
    })
  }
  return points
}

export function changeMarkers(input: {
  from: ISODate
  today: ISODate
  treatments: ReadonlyArray<Pick<SkinTreatment, 'name' | 'started_on' | 'ended_on'>>
  notes: ReadonlyArray<Pick<SkinNote, 'noted_on' | 'body' | 'is_change'>>
}): ChangeMarker[] {
  const { from, today, treatments, notes } = input
  const inRange = (d: ISODate) => d >= from && d <= today
  const out: ChangeMarker[] = []
  for (const t of treatments) {
    if (inRange(t.started_on)) out.push({ date: t.started_on, weekStart: weekStartISO(t.started_on), label: `Старт: ${t.name}`, kind: 'treatment-start' })
    if (t.ended_on && inRange(t.ended_on)) out.push({ date: t.ended_on, weekStart: weekStartISO(t.ended_on), label: `Стоп: ${t.name}`, kind: 'treatment-end' })
  }
  for (const n of notes) {
    if (n.is_change && inRange(n.noted_on)) out.push({ date: n.noted_on, weekStart: weekStartISO(n.noted_on), label: n.body, kind: 'note' })
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

// ── Zones ────────────────────────────────────────────────────────────────

/** A body zone; ids are stored in checks. Removed zones stay hidden so history keeps its labels. */
export interface Zone extends Option {
  hidden?: boolean
}

/** Default zone list. */
export const DEFAULT_ZONES: Zone[] = [
  { id: 'forehead', label: 'Лоб' },
  { id: 'nose', label: 'Нос' },
  { id: 'cheeks', label: 'Щёки' },
  { id: 'chin', label: 'Подбородок' },
  { id: 'jaw', label: 'Линия челюсти' },
  { id: 'neck', label: 'Шея' },
  { id: 'back', label: 'Спина' },
  { id: 'chest', label: 'Грудь' },
  { id: 'shoulders', label: 'Плечи' },
]

/** Zones from skin_settings.zones; malformed or empty → defaults. */
export function parseZones(v: Json | null | undefined): Zone[] {
  if (!Array.isArray(v)) return DEFAULT_ZONES
  const seen = new Set<string>()
  const out: Zone[] = []
  for (const z of v) {
    if (typeof z !== 'object' || z === null || Array.isArray(z)) continue
    const id = typeof z.id === 'string' ? z.id.trim() : ''
    const label = typeof z.label === 'string' ? z.label.trim() : ''
    if (id && label && !seen.has(id)) {
      seen.add(id)
      out.push(z.hidden === true ? { id, label, hidden: true } : { id, label })
    }
  }
  return out.some((z) => !z.hidden) ? out : DEFAULT_ZONES
}

/** Label for a stored zone id; falls back to the defaults, then to the id itself. */
export const zoneLabel = (id: string, zones: readonly Option[] = DEFAULT_ZONES): string =>
  zones.find((z) => z.id === id)?.label ?? DEFAULT_ZONES.find((z) => z.id === id)?.label ?? id
