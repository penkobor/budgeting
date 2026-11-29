/**
 * Data hooks for the skin app. Same Supabase client and auth session as the
 * budget app, but only ever touches the skin_* tables.
 */
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useMemo } from 'react'
import type {
  Json,
  SkinCheck,
  SkinCheckInsert,
  SkinDayLog,
  SkinNote,
  SkinNoteInsert,
  SkinSettings,
  SkinTracker,
  SkinTrackerInsert,
  SkinTrackerUpdate,
  SkinTreatment,
  SkinTreatmentInsert,
} from '@/lib/db.types'
import { CHECK_EVERY_DAYS, parseZones, shiftISO, todayISO } from './lib/logic'
import { parseTracker, type Entry, type EntryValue, type Tracker } from './lib/trackers'

const K = {
  treatments: ['skin_treatments'] as const,
  logs: ['skin_day_logs'] as const,
  trackers: ['skin_trackers'] as const,
  events: ['skin_tracker_events'] as const,
  checks: ['skin_checks'] as const,
  notes: ['skin_notes'] as const,
  settings: ['skin_settings'] as const,
}

/** Days of day-log history the app keeps in memory (streak + 12-week chart). */
const LOG_WINDOW_DAYS = 120

function unwrap<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) throw Object.assign(new Error(res.error.message), { code: res.error.code })
  return res.data as T
}

/**
 * PostgREST answers PGRST205 / 42P01 for a missing table and PGRST204 / 42703
 * for a missing column — i.e. a skin_* migration is not applied yet.
 */
export function isMissingSchemaError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code
  return code === 'PGRST205' || code === '42P01' || code === 'PGRST204' || code === '42703'
}

function useInvalidate() {
  const qc = useQueryClient()
  return (...keys: QueryKey[]) => Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })))
}

// ── Treatments ───────────────────────────────────────────────────────────

export function useTreatments() {
  return useQuery({
    queryKey: K.treatments,
    queryFn: async () =>
      unwrap(await supabase.from('skin_treatments').select('*').order('started_on', { ascending: false })) as SkinTreatment[],
  })
}

export function useAddTreatment() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (v: SkinTreatmentInsert) => unwrap(await supabase.from('skin_treatments').insert(v).select().single()),
    onSuccess: () => inv(K.treatments),
  })
}

export function useUpdateTreatment() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string; ended_on?: string | null; name?: string }) =>
      unwrap(await supabase.from('skin_treatments').update(patch).eq('id', id)),
    onSuccess: () => inv(K.treatments),
  })
}

export function useDeleteTreatment() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('skin_treatments').delete().eq('id', id)),
    onSuccess: () => inv(K.treatments),
  })
}

// ── Day logs (optimistic: these are the 10-second taps) ──────────────────

export function useDayLogs() {
  return useQuery({
    queryKey: K.logs,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('skin_day_logs')
          .select('*')
          .gte('day', shiftISO(todayISO(), -LOG_WINDOW_DAYS))
          .order('day'),
      ) as SkinDayLog[],
  })
}

export type DayLogPatch = Partial<Pick<SkinDayLog, 'applied_treatment_ids'>>

export function useUpsertDayLog() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ day, patch }: { day: string; patch: DayLogPatch }) =>
      unwrap(
        await supabase
          .from('skin_day_logs')
          .upsert({ day, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id,day' })
          .select()
          .single(),
      ) as SkinDayLog,
    onMutate: async ({ day, patch }) => {
      await qc.cancelQueries({ queryKey: K.logs })
      const prev = qc.getQueryData<SkinDayLog[]>(K.logs)
      qc.setQueryData<SkinDayLog[]>(K.logs, (list = []) => {
        const existing = list.find((l) => l.day === day)
        if (existing) return list.map((l) => (l.day === day ? { ...l, ...patch } : l))
        const draft: SkinDayLog = {
          id: `optimistic-${day}`,
          user_id: '',
          day,
          morning_done: false,
          evening_done: false,
          applied_treatment_ids: [],
          irritation: [],
          updated_at: new Date().toISOString(),
          ...patch,
        }
        return [...list, draft].sort((a, b) => (a.day < b.day ? -1 : 1))
      })
      return { prev }
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(K.logs, ctx.prev)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: K.logs }),
  })
}

// ── Trackers (routines and everything else the user tracks) ─────────────

const parseAll = (rows: SkinTracker[]): Tracker[] => rows.map(parseTracker)

export function useTrackers() {
  return useQuery({
    queryKey: K.trackers,
    queryFn: async () =>
      unwrap(await supabase.from('skin_trackers').select('*').order('sort_order').order('created_at')) as SkinTracker[],
    select: parseAll,
  })
}

export function useAddTrackers() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (rows: SkinTrackerInsert[]) => unwrap(await supabase.from('skin_trackers').insert(rows).select()),
    onSuccess: () => inv(K.trackers),
  })
}

export function useUpdateTracker() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string } & Omit<SkinTrackerUpdate, 'id' | 'user_id' | 'kind'>) =>
      unwrap(await supabase.from('skin_trackers').update(patch).eq('id', id)),
    onSuccess: () => inv(K.trackers),
  })
}

/** Rewrites sort_order for the given ids in list order. */
export function useReorderTrackers() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.all(ids.map((id, i) => supabase.from('skin_trackers').update({ sort_order: i }).eq('id', id)))
      results.forEach(unwrap)
    },
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: K.trackers })
      const prev = qc.getQueryData<SkinTracker[]>(K.trackers)
      const pos = new Map(ids.map((id, i) => [id, i]))
      qc.setQueryData<SkinTracker[]>(K.trackers, (rows = []) =>
        rows.map((r) => (pos.has(r.id) ? { ...r, sort_order: pos.get(r.id)! } : r)).sort((a, b) => a.sort_order - b.sort_order),
      )
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(K.trackers, ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: K.trackers }),
  })
}

/** Hard delete: the tracker and all its entries (FK cascade). */
export function useDeleteTracker() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('skin_trackers').delete().eq('id', id)),
    onSuccess: () => inv(K.trackers, K.events),
  })
}

// ── Entries: one per tracker per day ─────────────────────────────────────

/** Daily entries kept in memory: streak lookback and the 12-week chart. */
export const ENTRY_WINDOW_DAYS = 120
const PAGE = 1000 // Supabase's default max rows per response

/**
 * Entries of the last ENTRY_WINDOW_DAYS days, plus the whole (sparse) history
 * of «last time» trackers so an old pillowcase change is never lost. Paginated,
 * so many daily trackers cannot truncate the result.
 */
export function useEntries(trackers: Tracker[] | undefined) {
  const from = shiftISO(todayISO(), -ENTRY_WINDOW_DAYS)
  const sparseIds = (trackers ?? []).filter((t) => t.kind === 'last_time').map((t) => t.id).sort()
  return useQuery({
    queryKey: [...K.events, from, sparseIds.join(',')],
    enabled: trackers !== undefined,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const out: Entry[] = []
      for (let offset = 0; ; offset += PAGE) {
        let q = supabase.from('skin_tracker_events').select('tracker_id, done_on, value, items')
        q = sparseIds.length ? q.or(`done_on.gte.${from},tracker_id.in.(${sparseIds.join(',')})`) : q.gte('done_on', from)
        const rows = unwrap(await q.order('done_on', { ascending: false }).order('id').range(offset, offset + PAGE - 1)) as Entry[]
        out.push(...rows)
        if (rows.length < PAGE) return out
      }
    },
  })
}

type EntryWrite = { tracker_id: string; day: string; next: EntryValue | null }

/**
 * Sets (upserts) or clears one tracker's entry for a day. Optimistic, so every
 * tap is instant and independent of other in-flight taps.
 */
const WRITE_ENTRY = ['skin_write_entry'] as const

export function useWriteEntry() {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: WRITE_ENTRY,
    mutationFn: async ({ tracker_id, day, next }: EntryWrite) => {
      if (next == null) {
        unwrap(await supabase.from('skin_tracker_events').delete().eq('tracker_id', tracker_id).eq('done_on', day))
        return
      }
      unwrap(
        await supabase
          .from('skin_tracker_events')
          .upsert(
            { tracker_id, done_on: day, value: next.value, items: next.items, updated_at: new Date().toISOString() },
            { onConflict: 'tracker_id,done_on' },
          ),
      )
    },
    onMutate: async ({ tracker_id, day, next }) => {
      await qc.cancelQueries({ queryKey: K.events })
      const prev = qc.getQueriesData<Entry[]>({ queryKey: K.events })
      qc.setQueriesData<Entry[]>({ queryKey: K.events }, (list) => {
        if (!list) return list
        const rest = list.filter((e) => !(e.tracker_id === tracker_id && e.done_on === day))
        return next ? [{ tracker_id, done_on: day, ...next }, ...rest] : rest
      })
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev.forEach(([key, data]) => qc.setQueryData(key, data)),
    // Refetch only after the last in-flight tap, so a refetch never drops a pending one.
    onSettled: () => (qc.isMutating({ mutationKey: WRITE_ENTRY }) === 1 ? qc.invalidateQueries({ queryKey: K.events }) : undefined),
  })
}

// ── Weekly checks ────────────────────────────────────────────────────────

export function useChecks() {
  return useQuery({
    queryKey: K.checks,
    queryFn: async () =>
      unwrap(await supabase.from('skin_checks').select('*').order('checked_on', { ascending: false })) as SkinCheck[],
  })
}

export function useUpsertCheck() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (v: SkinCheckInsert & { checked_on: string }) =>
      unwrap(await supabase.from('skin_checks').upsert(v, { onConflict: 'user_id,checked_on' }).select().single()),
    onSuccess: () => inv(K.checks),
  })
}

export function useDeleteCheck() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('skin_checks').delete().eq('id', id)),
    onSuccess: () => inv(K.checks),
  })
}

// ── Notes ────────────────────────────────────────────────────────────────

export function useNotes() {
  return useQuery({
    queryKey: K.notes,
    queryFn: async () =>
      unwrap(
        await supabase.from('skin_notes').select('*').order('noted_on', { ascending: false }).order('created_at', { ascending: false }),
      ) as SkinNote[],
  })
}

export function useAddNote() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (v: SkinNoteInsert) => unwrap(await supabase.from('skin_notes').insert(v).select().single()),
    onSuccess: () => inv(K.notes),
  })
}

export function useDeleteNote() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('skin_notes').delete().eq('id', id)),
    onSuccess: () => inv(K.notes),
  })
}

// ── Settings ─────────────────────────────────────────────────────────────

export function useSettings() {
  const q = useQuery({
    queryKey: K.settings,
    queryFn: async () => unwrap(await supabase.from('skin_settings').select('*').maybeSingle()) as SkinSettings | null,
  })
  const data = useMemo(
    () => ({
      checkEveryDays: q.data?.check_every_days ?? CHECK_EVERY_DAYS,
      zones: parseZones(q.data?.zones),
    }),
    [q.data],
  )
  return { ...q, settings: data }
}

export function useSaveSettings() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: async (patch: { check_every_days?: number; zones?: Json }) =>
      unwrap(
        await supabase
          .from('skin_settings')
          .upsert({ ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
          .select()
          .single(),
      ),
    onSuccess: () => inv(K.settings),
  })
}
