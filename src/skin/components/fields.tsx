/** Form building blocks for the settings sheets. Inputs are 16px so iOS does not zoom on focus. */
import type { ReactNode } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import { ru } from 'date-fns/locale'
import { Minus, Plus } from 'lucide-react'
import { shiftISO, type ISODate } from '../lib/dates'
import { DAILY, WEEKDAY_SHORT, isDue, type Schedule } from '../lib/trackers'

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-5 first:mt-0">
      <div className="mb-2 text-[13px] font-semibold text-ink-soft">{label}</div>
      {children}
      {hint && <p className="mt-1.5 text-[12px] leading-snug text-ink-faint">{hint}</p>}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: ReadonlyArray<readonly [T, string]>
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" className="flex rounded-full bg-paper p-1">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={`min-h-[44px] flex-1 rounded-full px-2 text-[13px] font-semibold transition ${
            value === key ? 'bg-card text-ink shadow-puff' : 'text-ink-faint'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function Stepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  label,
}: {
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step?: number
  suffix?: string
  label: string
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)))
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-paper p-1">
      <button type="button" aria-label={`${label}: меньше`} onClick={() => set(value - step)} disabled={value <= min} className="grid h-11 w-11 place-items-center rounded-full bg-card text-ink shadow-puff disabled:opacity-40">
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-[64px] text-center text-[15px] font-semibold tabular-nums" aria-live="polite">
        {value.toLocaleString('ru-RU')}
        {suffix ? ` ${suffix}` : ''}
      </span>
      <button type="button" aria-label={`${label}: больше`} onClick={() => set(value + step)} disabled={value >= max} className="grid h-11 w-11 place-items-center rounded-full bg-card text-ink shadow-puff disabled:opacity-40">
        <Plus className="h-4 w-4" />
      </button>
    </div>
  )
}

const EMOJI = ['☀️', '🌙', '✅', '🔢', '🏷️', '🕒', '🧼', '🧴', '💧', '✨', '🪒', '🏋️', '😴', '😣', '🥤', '🍽️', '🍷', '🌞', '🪖', '💈', '🛏️', '🧺', '📱', '💡', '🩺', '🌡️', '✋', '🔴', '🫙', '🧊', '🍫', '🥛']

export function EmojiField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const list = value && !EMOJI.includes(value) ? [value, ...EMOJI] : EMOJI
  return (
    <div className="flex items-center gap-2">
      <div className="no-scrollbar -mx-1 flex flex-1 gap-1 overflow-x-auto px-1 py-0.5">
        {list.map((e) => (
          <button
            key={e}
            type="button"
            aria-label={`Значок ${e}`}
            aria-pressed={value === e}
            onClick={() => onChange(e)}
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-[22px] transition ${
              value === e ? 'bg-peach ring-2 ring-coral' : 'bg-paper'
            }`}
          >
            {e}
          </button>
        ))}
      </div>
      <input
        aria-label="Свой значок"
        placeholder="свой"
        value={EMOJI.includes(value) ? '' : value}
        onChange={(e) => onChange([...e.target.value.trim()].slice(0, 2).join(''))}
        className="h-11 w-16 shrink-0 rounded-2xl border border-line bg-paper text-center text-base outline-none focus:border-coral"
      />
    </div>
  )
}

export function WeekdayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <div className="flex justify-between gap-1">
      {WEEKDAY_SHORT.map((label, i) => {
        const d = i + 1
        const on = days.includes(d)
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b))}
            className={`h-11 w-11 rounded-full text-[13px] font-semibold uppercase transition ${
              on ? 'bg-coral text-coral-ink' : 'bg-paper text-ink-soft'
            }`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

/** Days until the schedule is next due, counting today as 0. */
function nextDueIn(s: Schedule, today: ISODate): number | null {
  for (let i = 0; i < 366; i++) if (isDue(s, shiftISO(today, i))) return i
  return null
}

function nextDueText(s: Schedule, today: ISODate): string {
  const n = nextDueIn(s, today)
  if (n == null) return 'ни разу'
  if (n === 0) return 'сегодня'
  if (n === 1) return 'завтра'
  return format(addDays(parseISO(today), n), 'EEEE, d MMMM', { locale: ru })
}

type Mode = 'inherit' | 'daily' | 'weekdays' | 'every'

/**
 * Schedule editor. With `inherit`, null means "whenever the routine runs"
 * (used for steps); otherwise the schedule is required.
 */
export function ScheduleField({
  value,
  onChange,
  today,
  inherit = false,
}: {
  value: Schedule | null
  onChange: (s: Schedule | null) => void
  today: ISODate
  inherit?: boolean
}) {
  const mode: Mode = value == null ? (inherit ? 'inherit' : 'daily') : value.type
  const options: ReadonlyArray<readonly [Mode, string]> = inherit
    ? [
        ['inherit', 'Всегда'],
        ['weekdays', 'Дни недели'],
        ['every', 'Каждые N'],
      ]
    : [
        ['daily', 'Каждый день'],
        ['weekdays', 'Дни недели'],
        ['every', 'Каждые N'],
      ]

  const setMode = (m: Mode) => {
    if (m === mode) return
    if (m === 'inherit') onChange(null)
    else if (m === 'daily') onChange(DAILY)
    else if (m === 'weekdays') onChange({ type: 'weekdays', days: [1, 4] })
    else onChange({ type: 'every', n: 2, from: today })
  }

  return (
    <div className="space-y-3">
      <Segmented value={mode} options={options} onChange={setMode} />
      {value?.type === 'weekdays' && (
        <>
          <WeekdayPicker days={value.days} onChange={(days) => onChange({ type: 'weekdays', days })} />
          {value.days.length === 0 && <p className="text-[12px] text-coral">Выбери хотя бы один день</p>}
        </>
      )}
      {value?.type === 'every' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] text-ink-soft">каждые</span>
            <Stepper label="Интервал" value={value.n} min={2} max={60} suffix="дн." onChange={(n) => onChange({ ...value, n })} />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-2.5">
            <div className="text-[13px] text-ink-soft">
              Ближайший раз: <b className="text-ink">{nextDueText(value, today)}</b>
            </div>
            <button
              type="button"
              onClick={() => onChange({ ...value, from: shiftISO(today, ((nextDueIn(value, today) ?? 0) + 1) % value.n) })}
              className="shrink-0 rounded-full px-2 py-2 text-[13px] font-semibold text-coral"
            >
              Сдвинуть
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
