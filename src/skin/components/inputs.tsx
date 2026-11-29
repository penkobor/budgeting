/**
 * Today-screen controls, one per tracker kind. Every control is a single tap
 * (no typing needed) and writes optimistically through `onWrite`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ListChecks, Minus, Plus, Undo2 } from 'lucide-react'
import { haptics } from '@/lib/haptics'
import { fmtNum, relativeDaysRu } from '../lib/dates'
import { trackerStatus } from '../lib/logic'
import { isDone, tickedSteps, type EntryValue, type Step, type TrackerOf } from '../lib/trackers'

export type Write = (next: EntryValue | null, opts?: { onSettled?: () => void }) => void

function Name({ emoji, name, sub }: { emoji: string | null; name: string; sub?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {emoji && <span aria-hidden className="text-[20px] leading-none">{emoji}</span>}
      <div className="min-w-0">
        <div className="truncate text-[15px] font-semibold">{name}</div>
        {sub && <div className="truncate text-[12px] text-ink-faint">{sub}</div>}
      </div>
    </div>
  )
}

// ── Routine tile ─────────────────────────────────────────────────────────

export function RoutineTile({
  t,
  day,
  steps,
  entry,
  offPlan,
  onWrite,
  onOpenSteps,
}: {
  t: TrackerOf<'routine'>
  day: string
  /** steps due that day */
  steps: Step[]
  entry: EntryValue | undefined
  offPlan?: boolean
  onWrite: Write
  onOpenSteps: () => void
}) {
  const done = isDone(entry)
  const ticked = tickedSteps(t.cfg, day, entry)
  const partial = !done && ticked.size > 0
  const toggle = () => {
    if (!done) haptics.success()
    onWrite(done ? null : { value: 1, items: steps.map((s) => s.id) })
  }
  return (
    <div className={`relative flex min-h-[148px] flex-col overflow-hidden rounded-blob transition-colors ${done ? 'bg-sage text-paper' : 'bg-card shadow-puff'}`}>
      <motion.button type="button" whileTap={{ scale: 0.97 }} onClick={toggle} aria-pressed={done} className="flex flex-1 flex-col p-4 text-left">
        <div className="flex w-full items-center justify-between">
          <span aria-hidden className="text-[22px] leading-none">{t.emoji ?? '✨'}</span>
          <span className={`grid h-8 w-8 place-items-center rounded-full border-2 ${done ? 'border-paper bg-paper text-sage' : 'border-line'}`}>
            {done && <Check className="h-4 w-4" strokeWidth={3} />}
          </span>
        </div>
        <div className="mt-auto pt-4">
          <div className={`break-words font-display font-bold leading-tight ${t.name.length > 12 ? 'text-[15px]' : 'text-[18px]'}`}>{t.name}</div>
          <div className={`mt-1 line-clamp-3 text-[12px] leading-snug ${done ? 'text-paper/80' : 'text-ink-faint'}`}>
            {offPlan ? 'сегодня не по плану' : steps.length ? steps.map((s) => s.name).join(' · ') : 'одним тапом'}
          </div>
        </div>
      </motion.button>
      {steps.length > 1 && (
        <button
          type="button"
          onClick={onOpenSteps}
          aria-label={`Шаги «${t.name}» по отдельности`}
          className={`absolute right-14 top-3 flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2.5 text-[12px] font-semibold ${
            done ? 'text-paper/90' : partial ? 'bg-peach text-ink' : 'text-ink-faint'
          }`}
        >
          {partial ? `${[...ticked].filter((id) => steps.some((s) => s.id === id)).length}/${steps.length}` : <ListChecks className="h-[18px] w-[18px]" />}
        </button>
      )}
    </div>
  )
}

// ── Rows for the «Отметки» section ───────────────────────────────────────

export function CheckRow({ t, entry, onWrite }: { t: TrackerOf<'check'>; entry: EntryValue | undefined; onWrite: Write }) {
  const on = isDone(entry)
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        if (!on) haptics.success()
        onWrite(on ? null : { value: 1, items: [] })
      }}
      className="flex min-h-[56px] w-full items-center justify-between gap-3 py-2 text-left"
    >
      <Name emoji={t.emoji} name={t.name} />
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 transition ${on ? 'border-sage bg-sage text-paper' : 'border-line'}`}>
        {on && <Check className="h-4 w-4" strokeWidth={3} />}
      </span>
    </button>
  )
}

export function ScaleRow({ t, entry, onWrite }: { t: TrackerOf<'scale'>; entry: EntryValue | undefined; onWrite: Write }) {
  const value = entry?.value ?? null
  return (
    <div className="py-3">
      <Name emoji={t.emoji} name={t.name} />
      <div className="mt-2.5 flex justify-between gap-2" role="radiogroup" aria-label={t.name}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onWrite(value === n ? null : { value: n, items: [] })}
            className={`h-11 flex-1 rounded-2xl text-[15px] font-semibold tabular-nums transition active:scale-95 ${
              value === n ? 'bg-coral text-coral-ink' : value != null && n < value ? 'bg-peach text-ink' : 'bg-paper text-ink-soft'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      {(t.cfg.low || t.cfg.high) && (
        <div className="mt-1 flex justify-between text-[11px] text-ink-faint">
          <span>{t.cfg.low}</span>
          <span>{t.cfg.high}</span>
        </div>
      )}
    </div>
  )
}

export function ChoiceRow({ t, entry, onWrite }: { t: TrackerOf<'choice'>; entry: EntryValue | undefined; onWrite: Write }) {
  const items = entry?.items ?? []
  const toggle = (id: string) => {
    const next = items.includes(id) ? items.filter((x) => x !== id) : [...items, id]
    onWrite(next.length ? { value: null, items: next } : null)
  }
  return (
    <div className="py-3">
      <Name emoji={t.emoji} name={t.name} />
      <div className="mt-2.5 flex flex-wrap gap-2">
        {t.cfg.options.map((o) => (
          <button key={o.id} type="button" aria-pressed={items.includes(o.id)} onClick={() => toggle(o.id)} className={`sk-chip min-h-[44px] ${items.includes(o.id) ? 'sk-chip-on' : ''}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * ± stepper with a short debounce, so tapping «+» five times is one request.
 * From empty, «+» starts at the last logged value for measurements (fractional
 * step, e.g. sleep hours) and at one step for counts (glasses, pimples).
 */
export function NumberRow({
  t,
  entry,
  lastValue,
  onWrite,
}: {
  t: TrackerOf<'number'>
  entry: EntryValue | undefined
  lastValue: number | null
  onWrite: Write
}) {
  const saved = entry?.value ?? null
  const [draft, setDraft] = useState<number | null | undefined>(undefined)
  const [typing, setTyping] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef<number | null | undefined>(undefined)
  const shown = draft !== undefined ? draft : saved
  const { step, unit, target } = t.cfg

  const onWriteRef = useRef(onWrite)
  useEffect(() => {
    onWriteRef.current = onWrite
  })
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    if (pending.current === undefined) return
    const v = pending.current
    pending.current = undefined
    onWriteRef.current(v == null ? null : { value: v, items: [] }, { onSettled: () => setDraft((d) => (pending.current === undefined ? undefined : d)) })
  }, [])
  // leaving the screen mid-debounce still saves
  useEffect(() => flush, [flush])

  const set = (v: number | null) => {
    const clean = v == null ? null : Math.max(0, Math.round(v * 100) / 100)
    setDraft(clean)
    pending.current = clean
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 700)
  }
  const plus = () => set(shown == null ? (step < 1 ? (lastValue ?? target ?? step) : step) : shown + step)
  const minus = () => shown != null && set(shown - step <= 0 ? null : shown - step)
  const reached = target != null && shown != null && shown >= target

  return (
    <div className="flex min-h-[64px] items-center justify-between gap-3 py-2">
      <Name emoji={t.emoji} name={t.name} sub={target != null ? `цель ${fmtNum(target)}${unit ? ` ${unit}` : ''}` : undefined} />
      <div className={`flex shrink-0 items-center gap-1 rounded-full p-1 ${reached ? 'bg-sage-soft' : 'bg-paper'}`}>
        <button type="button" aria-label={`${t.name}: меньше`} onClick={minus} disabled={shown == null} className="grid h-11 w-11 place-items-center rounded-full bg-card shadow-puff disabled:opacity-40">
          <Minus className="h-4 w-4" />
        </button>
        {typing ? (
          <input
            autoFocus
            inputMode="decimal"
            aria-label={t.name}
            defaultValue={shown ?? ''}
            onBlur={(e) => {
              setTyping(false)
              const raw = e.target.value.replace(',', '.').trim()
              const n = Number(raw)
              set(raw === '' || !Number.isFinite(n) ? null : n)
              flush()
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="w-16 bg-transparent text-center text-base font-semibold outline-none"
          />
        ) : (
          <button type="button" onClick={() => setTyping(true)} aria-label={`${t.name}: ввести число`} className="min-h-[44px] min-w-[64px] px-1 text-center text-[15px] font-semibold tabular-nums">
            {shown == null ? <span className="text-ink-faint">—</span> : fmtNum(shown)}
            {shown != null && unit ? <span className="ml-1 text-[12px] font-medium text-ink-faint">{unit}</span> : null}
          </button>
        )}
        <button type="button" aria-label={`${t.name}: больше`} onClick={plus} className="grid h-11 w-11 place-items-center rounded-full bg-ink text-paper">
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

// ── «Последний раз» card ─────────────────────────────────────────────────

export function LastTimeCard({
  t,
  today,
  day,
  lastDone,
  doneOnDay,
  onWrite,
}: {
  t: TrackerOf<'last_time'>
  today: string
  day: string
  lastDone: string | null
  doneOnDay: boolean
  onWrite: Write
}) {
  const st = trackerStatus(lastDone, t.interval_days, today)
  return (
    <div className="flex flex-col rounded-[20px] border border-line p-3.5">
      <div className="flex items-center gap-2 text-[15px] font-semibold">
        <span aria-hidden>{t.emoji}</span>
        <span className="truncate">{t.name}</span>
      </div>
      <div className={`mt-1 text-[13px] ${st.overdue ? 'font-semibold text-coral' : 'text-ink-soft'}`}>
        {st.daysAgo == null ? 'ещё не отмечал' : relativeDaysRu(st.daysAgo)}
        {st.dueIn != null && st.dueIn > 0 && st.daysAgo !== 0 && <span className="text-ink-faint"> · ещё {st.dueIn} дн.</span>}
      </div>
      {doneOnDay ? (
        <button type="button" onClick={() => onWrite(null)} className="mt-auto inline-flex min-h-[44px] items-center gap-1.5 self-start pt-2 text-[13px] font-medium text-ink-faint">
          <Undo2 className="h-3.5 w-3.5" /> отменить
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            haptics.success()
            onWrite({ value: null, items: [] })
          }}
          className="mt-3 min-h-[44px] rounded-full bg-ink py-2 text-[13px] font-semibold text-paper active:scale-95"
        >
          {t.cfg.action}
          {day !== today ? ' в этот день' : ''}
        </button>
      )}
    </div>
  )
}
