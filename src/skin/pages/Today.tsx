import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import { ru } from 'date-fns/locale'
import { Check, ChevronLeft, ChevronRight, Flame, Plus, Sparkles } from 'lucide-react'
import { haptics } from '@/lib/haptics'
import type { SkinTreatment } from '@/lib/db.types'
import { useAddTrackers, useChecks, useDayLogs, useEntries, useSettings, useTrackers, useTreatments, useUpsertDayLog, useWriteEntry } from '../hooks'
import {
  DAY_FORMS,
  FIRST_CHANGES_WEEKS,
  TREATMENT_EVAL_WEEKS,
  checkDue,
  isTreatmentActive,
  isTreatmentCurrent,
  pluralRu,
  relativeDaysRu,
  shiftISO,
  todayISO,
  treatmentProgress,
} from '../lib/logic'
import {
  entryKey,
  indexEntries,
  isDue,
  isKind,
  lastDoneByTracker,
  routineStreak,
  stepsDue,
  tickedSteps,
  toggleStep,
  type Entry,
  type EntryValue,
  type Tracker,
  type TrackerOf,
} from '../lib/trackers'
import { STARTER_KEYS, fromTemplate, templateByKey } from '../lib/templates'
import { CheckRow, ChoiceRow, LastTimeCard, NumberRow, RoutineTile, ScaleRow, type Write } from '../components/inputs'
import { Sheet } from '../components/Sheet'
import { ErrorNote, Section, SectionLink, Spinner } from '../components/ui'

const PHASE_TEXT = {
  early: 'Рано судить: первые изменения обычно видны на 6–8 неделе',
  'first-changes': 'Окно первых изменений: сравни с исходной проверкой',
  'keep-going': 'Продолжай: схему обычно оценивают к 12 неделе',
  evaluate: '12 недель позади: время честно оценить результат',
} as const

/** How far back the day pager goes. */
const MAX_BACK_DAYS = 30

export function TodayPage() {
  const today = todayISO()
  const [day, setDay] = useState(today)
  const trackers = useTrackers()
  const entries = useEntries(trackers.data)
  const treatments = useTreatments()
  const logs = useDayLogs()
  const checks = useChecks()
  const { settings } = useSettings()

  const error = trackers.error || entries.error || treatments.error || logs.error || checks.error
  const loading = trackers.isLoading || entries.isLoading || treatments.isLoading

  const active = useMemo(() => (trackers.data ?? []).filter((t) => !t.archived), [trackers.data])
  const routines = active.filter(isKind('routine'))
  const daily = active.filter((t) => t.kind === 'check' || t.kind === 'number' || t.kind === 'scale' || t.kind === 'choice')
  const lastTime = active.filter(isKind('last_time'))
  const list = useMemo(() => entries.data ?? [], [entries.data])
  const idx = useMemo(() => indexEntries(list), [list])
  const streak = useMemo(() => routineStreak(routines, list, today), [routines, list, today])

  const isToday = day === today
  const lastCheck = checks.data?.[0]?.checked_on ?? null
  const due = checkDue(lastCheck, today, settings.checkEveryDays)

  return (
    <div className="space-y-4">
      <DayHeader day={day} today={today} streak={streak} onChange={setDay} />
      {!isToday && (
        <button type="button" onClick={() => setDay(today)} className="flex w-full items-center justify-between rounded-2xl bg-peach px-4 py-3 text-left text-[13px]">
          <span>
            Заполняешь <b>{format(parseISO(day), 'd MMMM', { locale: ru })}</b>: отметки сохранятся в тот день
          </span>
          <span className="shrink-0 font-semibold text-coral">к сегодня</span>
        </button>
      )}

      <ErrorNote error={error} />
      {loading ? (
        <Spinner />
      ) : (
        <>
          {routines.length ? <Routines routines={routines} day={day} idx={idx} /> : <Starter trackers={trackers.data ?? []} today={today} />}

          <Treatments day={day} today={today} treatments={treatments.data ?? []} applied={logs.data?.find((l) => l.day === day)?.applied_treatment_ids ?? []} />

          {daily.length > 0 ? (
            <Section title="Отметки" action={<SectionLink to="/care">Настроить</SectionLink>}>
              <div className="-my-1 divide-y divide-line">
                {daily.map((t) => (
                  <DailyRow key={t.id} t={t} day={day} entry={idx.get(entryKey(t.id, day))} entries={list} />
                ))}
              </div>
            </Section>
          ) : (
            <Link to="/care?add=tracker" className="sk-card flex items-center gap-4 p-5">
              <Sparkles className="h-5 w-5 shrink-0 text-coral" />
              <div className="flex-1">
                <div className="font-semibold">Что ещё отмечать?</div>
                <div className="mt-0.5 text-[13px] text-ink-soft">Сон, стресс, еда, SPF — и сравнивай с кожей в «Динамике».</div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-ink-faint" />
            </Link>
          )}

          {lastTime.length > 0 && <LastTimeSection trackers={lastTime} today={today} day={day} entries={list} idx={idx} />}

          {isToday && due.due && (
            <Link to="/progress" className="sk-card flex items-center gap-4 bg-coral p-5 text-coral-ink">
              <div className="flex-1">
                <div className="font-display text-[15px] font-bold">{lastCheck ? 'Пора проверки' : 'Точка отсчёта'}</div>
                <div className="mt-1 text-[13px] opacity-90">
                  {lastCheck
                    ? `Последняя — ${relativeDaysRu(due.daysAgo ?? 0)}. Посчитай воспалённые прыщи.`
                    : 'Посчитай воспалённые прыщи сегодня, чтобы было с чем сравнивать.'}
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0" />
            </Link>
          )}
        </>
      )}
    </div>
  )
}

function DayHeader({ day, today, streak, onChange }: { day: string; today: string; streak: number; onChange: (d: string) => void }) {
  const d = parseISO(day)
  const back = shiftISO(today, -MAX_BACK_DAYS)
  const kicker =
    day === today ? format(d, 'EEEE', { locale: ru }) : day === shiftISO(today, -1) ? `вчера, ${format(d, 'EEEE', { locale: ru })}` : format(d, 'EEEE', { locale: ru })
  return (
    <header className="flex items-end justify-between gap-3 px-1 pb-3 pt-2">
      <div className="min-w-0">
        <div className="sk-title mb-1">{kicker}</div>
        <div className="-ml-2.5 flex items-center">
          <button type="button" aria-label="Предыдущий день" disabled={day <= back} onClick={() => onChange(shiftISO(day, -1))} className="grid h-11 w-10 place-items-center text-ink-faint disabled:opacity-30">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-[28px] font-bold leading-[1.05] tracking-tight">{format(d, 'd MMMM', { locale: ru })}</h1>
          {day < today && (
            <button type="button" aria-label="Следующий день" onClick={() => onChange(shiftISO(day, 1))} className="grid h-11 w-10 place-items-center text-ink-faint">
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
      {streak > 0 && (
        <div className="mb-1 flex shrink-0 items-center gap-1.5 rounded-full bg-peach px-3 py-1.5 text-sm font-semibold text-ink" title="Дней подряд со всеми рутинами">
          <Flame className="h-4 w-4 text-coral" />
          {streak} {pluralRu(streak, DAY_FORMS)}
        </div>
      )}
    </header>
  )
}

/** Each row owns its mutation, so taps on different trackers never wait on each other. */
function useWriter(trackerId: string, day: string): Write {
  const m = useWriteEntry()
  return (next, opts) => m.mutate({ tracker_id: trackerId, day, next }, opts)
}

// ── Routines ─────────────────────────────────────────────────────────────

function Routines({ routines, day, idx }: { routines: TrackerOf<'routine'>[]; day: string; idx: Map<string, Entry> }) {
  const [showOff, setShowOff] = useState(false)
  const [stepsFor, setStepsFor] = useState<string | null>(null)
  const dueToday = routines.filter((r) => isDue(r.cfg.schedule, day))
  // A routine done on an off day still shows, so the tick can be undone.
  const off = routines.filter((r) => !isDue(r.cfg.schedule, day))
  const shown = [...dueToday, ...off.filter((r) => showOff || idx.has(entryKey(r.id, day)))]
  const hidden = off.filter((r) => !shown.includes(r))
  const open = routines.find((r) => r.id === stepsFor)

  return (
    <>
      {shown.length > 0 ? (
        <div className="grid grid-cols-2 gap-3">
          {shown.map((r) => (
            <RoutineCell key={r.id} r={r} day={day} entry={idx.get(entryKey(r.id, day))} offPlan={!isDue(r.cfg.schedule, day)} onOpenSteps={() => setStepsFor(r.id)} />
          ))}
        </div>
      ) : (
        <div className="sk-card p-5 text-[14px] text-ink-soft">На этот день рутин по плану нет.</div>
      )}
      {hidden.length > 0 && (
        <button type="button" onClick={() => setShowOff(true)} className="w-full rounded-2xl px-4 py-2 text-left text-[13px] text-ink-faint">
          Не по плану: {hidden.map((r) => r.name).join(', ')} · <span className="font-semibold text-ink-soft">показать</span>
        </button>
      )}
      {open && <StepsSheet r={open} day={day} entry={idx.get(entryKey(open.id, day))} onClose={() => setStepsFor(null)} />}
    </>
  )
}

function RoutineCell({ r, day, entry, offPlan, onOpenSteps }: { r: TrackerOf<'routine'>; day: string; entry: Entry | undefined; offPlan: boolean; onOpenSteps: () => void }) {
  const write = useWriter(r.id, day)
  // On an off day, all steps are offered (the user chose to do it anyway).
  const steps = offPlan ? r.cfg.steps : stepsDue(r.cfg, day)
  return <RoutineTile t={r} day={day} steps={steps} entry={entry} offPlan={offPlan} onWrite={write} onOpenSteps={onOpenSteps} />
}

function StepsSheet({ r, day, entry, onClose }: { r: TrackerOf<'routine'>; day: string; entry: EntryValue | undefined; onClose: () => void }) {
  const write = useWriter(r.id, day)
  const steps = stepsDue(r.cfg, day)
  const list = steps.length ? steps : r.cfg.steps
  const ticked = tickedSteps(r.cfg, day, entry)
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${r.emoji ?? ''} ${r.name}`.trim()}
      footer={
        <button type="button" onClick={onClose} className="sk-btn w-full py-3.5">
          Готово
        </button>
      }
    >
      <ul className="space-y-2">
        {list.map((s) => {
          const on = ticked.has(s.id)
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  if (!on) haptics.light()
                  write(toggleStep(r.cfg, day, entry, s.id))
                }}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-4 text-left transition ${on ? 'bg-sage-soft' : 'bg-paper'}`}
              >
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-sage bg-sage text-paper' : 'border-line'}`}>
                  {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
                <span className={`text-[15px] ${on ? 'text-ink-soft line-through decoration-ink-faint' : 'font-medium'}`}>{s.name}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

function Starter({ trackers, today }: { trackers: Tracker[]; today: string }) {
  const add = useAddTrackers()
  const names = new Set(trackers.filter((t) => !t.archived).map((t) => t.name.toLowerCase()))
  const rows = STARTER_KEYS.map((k) => templateByKey(k)!)
    .filter((t) => !names.has(t.name.toLowerCase()))
    .map((t, i) => fromTemplate(t, today, trackers.length + i))
  return (
    <section className="sk-card p-5">
      <div className="font-display text-[17px] font-bold">Собери свой уход</div>
      <p className="mt-1.5 text-[13px] leading-snug text-ink-soft">
        Рутины — это то, что отмечаешь одним тапом: утро, вечер, бритьё, скин-сайклинг. Шаги и расписание — свои.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {rows.length > 0 && (
          <button type="button" disabled={add.isPending} onClick={() => add.mutate(rows)} className="sk-btn py-3.5">
            <Plus className="h-4 w-4" /> {rows.map((r) => r.name).join(', ')}
          </button>
        )}
        <Link to="/care?add=routine" className="sk-btn-ghost py-3">
          Собрать самому
        </Link>
      </div>
      <div className="mt-3 empty:hidden">
        <ErrorNote error={add.error} />
      </div>
    </section>
  )
}

// ── Treatments ───────────────────────────────────────────────────────────

function Treatments({ day, today, treatments, applied }: { day: string; today: string; treatments: SkinTreatment[]; applied: string[] }) {
  const upsert = useUpsertDayLog()
  const shown = treatments.filter((t) => (day === today ? isTreatmentCurrent(t, today) : isTreatmentActive(t, day)))
  if (!shown.length) return null
  const toggle = (id: string) => {
    const on = applied.includes(id)
    if (!on) haptics.success()
    upsert.mutate({ day, patch: { applied_treatment_ids: on ? applied.filter((x) => x !== id) : [...applied, id] } })
  }
  return (
    <Section title="Средство" action={<SectionLink to="/care">Настроить</SectionLink>}>
      <div className="space-y-5">
        {shown.map((t) => {
          const p = treatmentProgress(t.started_on, day)
          const on = applied.includes(t.id)
          return (
            <div key={t.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[17px] font-semibold">{t.name}</div>
                  <div className="text-[13px] text-ink-soft">
                    неделя {p.week} из {TREATMENT_EVAL_WEEKS}
                  </div>
                </div>
                <button type="button" onClick={() => toggle(t.id)} className={`sk-chip min-h-[44px] shrink-0 ${on ? 'border-sage bg-sage text-paper' : ''}`}>
                  {on ? <Check className="h-4 w-4" /> : null}
                  {on ? 'Нанёс' : 'Нанести'}
                </button>
              </div>
              <TreatmentBar fraction={p.fraction} />
              <p className="mt-2 text-[12px] leading-snug text-ink-faint">{PHASE_TEXT[p.phase]}</p>
            </div>
          )
        })}
      </div>
      <div className="mt-3 empty:hidden">
        <ErrorNote error={upsert.error} />
      </div>
    </Section>
  )
}

function TreatmentBar({ fraction }: { fraction: number }) {
  const [from, to] = FIRST_CHANGES_WEEKS
  const left = ((from - 1) / TREATMENT_EVAL_WEEKS) * 100
  const width = ((to - from + 1) / TREATMENT_EVAL_WEEKS) * 100
  return (
    <div className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-line">
      <div className="absolute inset-y-0 bg-sage/25" style={{ left: `${left}%`, width: `${width}%` }} />
      <div className="absolute inset-y-0 left-0 rounded-full bg-coral" style={{ width: `${Math.max(3, fraction * 100)}%` }} />
    </div>
  )
}

// ── Daily trackers ───────────────────────────────────────────────────────

function DailyRow({ t, day, entry, entries }: { t: Tracker; day: string; entry: Entry | undefined; entries: Entry[] }) {
  const write = useWriter(t.id, day)
  switch (t.kind) {
    case 'check':
      return <CheckRow t={t} entry={entry} onWrite={write} />
    case 'scale':
      return <ScaleRow t={t} entry={entry} onWrite={write} />
    case 'choice':
      return <ChoiceRow t={t} entry={entry} onWrite={write} />
    case 'number': {
      // entries are newest first: the latest earlier value seeds «+» for measurements
      const last = entries.find((e) => e.tracker_id === t.id && e.done_on < day && e.value != null)?.value ?? null
      return <NumberRow key={`${t.id}-${day}`} t={t} entry={entry} lastValue={last} onWrite={write} />
    }
    default:
      return null
  }
}

// ── Last time ────────────────────────────────────────────────────────────

function LastTimeSection({
  trackers,
  today,
  day,
  entries,
  idx,
}: {
  trackers: TrackerOf<'last_time'>[]
  today: string
  day: string
  entries: Entry[]
  idx: Map<string, Entry>
}) {
  const last = useMemo(() => lastDoneByTracker(entries), [entries])
  return (
    <Section title="Последний раз" action={<SectionLink to="/care">Настроить</SectionLink>}>
      <div className="grid grid-cols-2 gap-3">
        {trackers.map((t) => (
          <LastTimeCell key={t.id} t={t} today={today} day={day} lastDone={last.get(t.id) ?? null} doneOnDay={idx.has(entryKey(t.id, day))} />
        ))}
      </div>
    </Section>
  )
}

function LastTimeCell(props: { t: TrackerOf<'last_time'>; today: string; day: string; lastDone: string | null; doneOnDay: boolean }) {
  const write = useWriter(props.t.id, props.day)
  return <LastTimeCard {...props} onWrite={write} />
}
