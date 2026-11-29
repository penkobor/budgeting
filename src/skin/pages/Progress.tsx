import { useEffect, useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ru } from 'date-fns/locale'
import { Loader2, Minus, Plus, Trash2 } from 'lucide-react'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { haptics } from '@/lib/haptics'
import type { SkinCheck } from '@/lib/db.types'
import { useChecks, useDayLogs, useDeleteCheck, useEntries, useNotes, useSettings, useTrackers, useTreatments, useUpsertCheck } from '../hooks'
import {
  changeMarkers,
  needsDermatologist,
  shiftISO,
  todayISO,
  weekStartISO,
  weeklySeries,
  zoneLabel,
  type Zone,
} from '../lib/logic'
import { formatWeekValue, isKind, trackerWeekly, type Tracker } from '../lib/trackers'
import { Chip, ErrorNote, PageHeader, Section, Spinner, Warning } from '../components/ui'

const WEEKS = 12

export function ProgressPage() {
  const today = todayISO()
  const checks = useChecks()
  const logs = useDayLogs()
  const treatments = useTreatments()
  const notes = useNotes()
  const trackers = useTrackers()
  const entries = useEntries(trackers.data)
  const { settings } = useSettings()
  const [overlayId, setOverlayId] = useState<string | null>(null)

  const error = checks.error || logs.error || treatments.error || notes.error || trackers.error || entries.error
  const todays = checks.data?.find((c) => c.checked_on === today)

  const routines = useMemo(() => (trackers.data ?? []).filter(isKind('routine')), [trackers.data])
  const series = useMemo(
    () =>
      weeklySeries({
        today,
        weeks: WEEKS,
        checks: checks.data ?? [],
        logs: logs.data ?? [],
        treatments: treatments.data ?? [],
        routines,
        entries: entries.data ?? [],
      }),
    [today, checks.data, logs.data, treatments.data, routines, entries.data],
  )
  const overlayable = (trackers.data ?? []).filter((t) => !t.archived)
  const overlay = useMemo(() => {
    const t = trackers.data?.find((x) => x.id === overlayId && !x.archived)
    return t ? { t, weeks: trackerWeekly(t, entries.data ?? [], today, WEEKS) } : null
  }, [trackers.data, overlayId, entries.data, today])
  const markers = useMemo(
    () =>
      changeMarkers({
        from: shiftISO(weekStartISO(today), -7 * (WEEKS - 1)),
        today,
        treatments: treatments.data ?? [],
        notes: notes.data ?? [],
      }),
    [today, treatments.data, notes.data],
  )

  return (
    <div className="space-y-4">
      <PageHeader kicker="12 недель" title="Динамика" />
      <ErrorNote error={error} />
      {checks.isLoading ? (
        <Spinner />
      ) : (
        <>
          <CheckForm
            key={todays?.id ?? 'new'}
            today={today}
            zones={settings.zones}
            existing={todays}
            previous={checks.data?.find((c) => c.checked_on !== today)}
          />
          <Section
            title={`${WEEKS} недель`}
            hint={
              <>
                Линия — воспалённые прыщи по последней проверке недели.
                {series.some((p) => p.routinePct != null || p.treatmentPct != null) && (
                  <>
                    {' '}Столбики — регулярность
                    {series.some((p) => p.routinePct != null) && (
                      <>
                        : <span className="font-semibold text-sage">рутины</span>
                      </>
                    )}
                    {series.some((p) => p.treatmentPct != null) && (
                      <>
                        {series.some((p) => p.routinePct != null) ? ' и ' : ': '}
                        <span className="font-semibold text-amber">средство</span>
                      </>
                    )}
                    , % дней.
                  </>
                )}
              </>
            }
          >
            <Chart series={series} markers={markers.map((m) => m.weekStart)} overlay={overlay} />
            {overlayable.length > 0 && (
              <div className="mt-4">
                <div className="mb-2 text-[12px] font-semibold text-ink-faint">Сравнить с</div>
                <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
                  {overlayable.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={overlayId === t.id}
                      onClick={() => setOverlayId(overlayId === t.id ? null : t.id)}
                      className={`sk-chip min-h-[44px] shrink-0 ${overlayId === t.id ? 'border-ink bg-ink text-paper' : ''}`}
                    >
                      {t.emoji} {t.name}
                    </button>
                  ))}
                </div>
                {overlay && <OverlayNote t={overlay.t} weeks={overlay.weeks} />}
              </div>
            )}
            {markers.length > 0 && (
              <ul className="mt-4 space-y-2 border-t border-line pt-4">
                {markers.map((m, i) => (
                  <li key={i} className="flex gap-3 text-[13px]">
                    <span className="w-14 shrink-0 tabular-nums text-ink-faint">{format(parseISO(m.date), 'd MMM', { locale: ru })}</span>
                    <span className={m.kind === 'note' ? 'text-ink' : 'font-semibold text-coral'}>{m.label}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-[12px] leading-snug text-ink-faint">
              Совпадение на графике подсказывает, что проверить дальше, но одно совпадение не доказывает причину.
            </p>
          </Section>
          <History checks={checks.data ?? []} zones={settings.zones} />
        </>
      )}
    </div>
  )
}

function CheckForm({ today, zones: allZones, existing, previous }: { today: string; zones: Zone[]; existing?: SkinCheck; previous?: SkinCheck }) {
  const save = useUpsertCheck()
  const [count, setCount] = useState(existing?.inflamed_count ?? previous?.inflamed_count ?? 0)
  const [zones, setZones] = useState<string[]>(existing?.zones ?? previous?.zones ?? [])
  const [nodules, setNodules] = useState(existing?.deep_nodules ?? false)
  const [scars, setScars] = useState(existing?.new_scars ?? false)
  const [note, setNote] = useState(existing?.note ?? '')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => setSaved(false), 2000)
    return () => clearTimeout(t)
  }, [saved])

  const bump = (d: number) => setCount((c) => Math.max(0, Math.min(500, c + d)))
  const toggleZone = (z: string) => setZones((list) => (list.includes(z) ? list.filter((x) => x !== z) : [...list, z]))

  const submit = () =>
    save.mutate(
      { checked_on: today, inflamed_count: count, zones, deep_nodules: nodules, new_scars: scars, note: note.trim() || null },
      {
        onSuccess: () => {
          haptics.success()
          setSaved(true)
        },
      },
    )

  return (
    <Section
      title={existing ? 'Проверка за сегодня · сохранена' : 'Проверка за сегодня'}
      hint="Примерно посчитай активные воспалённые прыщи, при одинаковом свете."
    >
      <div className="flex items-center justify-between rounded-[22px] bg-paper p-2">
        <StepButton onClick={() => bump(-1)} label="Меньше">
          <Minus className="h-5 w-5" />
        </StepButton>
        <div className="text-center">
          <input
            inputMode="numeric"
            aria-label="Воспалённых прыщей"
            value={count}
            onChange={(e) => setCount(Math.max(0, Math.min(500, Number(e.target.value.replace(/\D/g, '')) || 0)))}
            className="w-24 bg-transparent text-center font-display text-[44px] font-bold leading-none outline-none"
          />
          <div className="text-[12px] text-ink-faint">воспалённых</div>
        </div>
        <StepButton onClick={() => bump(1)} label="Больше">
          <Plus className="h-5 w-5" />
        </StepButton>
      </div>
      {previous && (
        <div className="mt-2 text-center text-[12px] text-ink-faint">
          в прошлый раз ({format(parseISO(previous.checked_on), 'd MMM', { locale: ru })}): {previous.inflamed_count}
        </div>
      )}

      <div className="mt-5 sk-title">Где обычно</div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {allZones
          .filter((z) => !z.hidden || zones.includes(z.id))
          .map((z) => (
            <Chip key={z.id} on={zones.includes(z.id)} onClick={() => toggleZone(z.id)}>
              {z.label}
            </Chip>
          ))}
      </div>

      <div className="mt-5 space-y-2.5">
        <Check label="Есть глубокие болезненные узлы" on={nodules} onChange={setNodules} />
        <Check label="Появляются рубцы" on={scars} onChange={setScars} />
      </div>
      {needsDermatologist({ deep_nodules: nodules, new_scars: scars }) && (
        <div className="mt-3">
          <Warning>
            <b>Запишись к дерматологу сейчас</b>, не жди 12 недель. Узлы и рубцы — повод подобрать лечение со специалистом.
          </Warning>
        </div>
      )}

      <textarea
        className="sk-input mt-5 min-h-[72px] resize-none"
        placeholder="Заметка (по желанию)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="button" disabled={save.isPending} onClick={submit} className="sk-btn mt-4 w-full py-3.5">
        {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {saved ? 'Сохранено' : existing ? 'Обновить' : 'Сохранить'}
      </button>
      <div className="mt-3 empty:hidden">
        <ErrorNote error={save.error} />
      </div>
    </Section>
  )
}

function StepButton({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-14 w-14 place-items-center rounded-full bg-card text-ink shadow-puff active:scale-90"
    >
      {children}
    </button>
  )
}

function Check({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-[14px]">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[rgb(var(--coral))]" />
      {label}
    </label>
  )
}

type Overlay = { t: Tracker; weeks: ReturnType<typeof trackerWeekly> } | null

function Chart({ series, markers, overlay }: { series: ReturnType<typeof weeklySeries>; markers: string[]; overlay: Overlay }) {
  const hasChecks = series.some((p) => p.inflamed != null)
  const hasRoutine = series.some((p) => p.routinePct != null)
  const hasTreatment = series.some((p) => p.treatmentPct != null)
  const data = series.map((p, i) => ({ ...p, routine: p.routinePct, treatment: p.treatmentPct, overlay: overlay?.weeks[i]?.value ?? null }))
  const overlayPct = overlay && ['routine', 'check', 'choice'].includes(overlay.t.kind)
  const labelFor = new Map(series.map((p) => [p.weekStart, p.label]))
  const markerLabels = [...new Set(markers.map((m) => labelFor.get(m)).filter(Boolean))] as string[]

  return (
    <div className="relative -mx-2 h-56">
      {!hasChecks && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-10 text-center text-[13px] text-ink-faint">
          Первая точка появится после проверки
        </div>
      )}
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: 'rgb(var(--ink-faint))' }} interval={1} />
          <YAxis yAxisId="count" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: 'rgb(var(--ink-faint))' }} />
          <YAxis yAxisId="pct" orientation="right" domain={[0, 100]} hide />
          <YAxis yAxisId="overlay" orientation="right" domain={overlayPct ? [0, 100] : overlay?.t.kind === 'scale' ? [1, 5] : [0, 'auto']} hide />
          <Tooltip
            cursor={{ fill: 'rgb(var(--line) / 0.5)' }}
            contentStyle={{
              background: 'rgb(var(--card))',
              border: '1px solid rgb(var(--line))',
              borderRadius: 16,
              fontSize: 12,
              color: 'rgb(var(--ink))',
            }}
            formatter={(value, name) =>
              name === 'routine'
                ? [`${value}%`, 'рутина']
                : name === 'treatment'
                  ? [`${value}%`, 'средство']
                  : name === 'inflamed'
                    ? [value, 'воспалённых']
                    : name === 'overlay' && overlay
                      ? [formatWeekValue(overlay.t, Number(value)), overlay.t.name]
                      : [value, String(name)]
            }
            labelFormatter={(l) => `неделя с ${l}`}
          />
          {hasRoutine && <Bar yAxisId="pct" dataKey="routine" fill="rgb(var(--sage) / 0.35)" radius={[5, 5, 0, 0]} barSize={hasTreatment ? 7 : 14} />}
          {hasTreatment && (
            <Bar yAxisId="pct" dataKey="treatment" fill="rgb(var(--amber) / 0.45)" radius={[5, 5, 0, 0]} barSize={7} />
          )}
          {markerLabels.map((l) => (
            <ReferenceLine key={l} yAxisId="count" x={l} stroke="rgb(var(--coral))" strokeDasharray="3 4" />
          ))}
          <Line
            yAxisId="count"
            type="monotone"
            dataKey="inflamed"
            stroke="rgb(var(--coral))"
            strokeWidth={3}
            dot={{ r: 4, fill: 'rgb(var(--coral))', strokeWidth: 0 }}
            connectNulls
          />
          {overlay && (
            <Line
              yAxisId="overlay"
              type="monotone"
              dataKey="overlay"
              stroke="rgb(var(--ink))"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={{ r: 3, fill: 'rgb(var(--ink))', strokeWidth: 0 }}
              connectNulls
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

function OverlayNote({ t, weeks }: { t: Tracker; weeks: ReturnType<typeof trackerWeekly> }) {
  const last = [...weeks].reverse().find((w) => w.value != null)
  return (
    <p className="mt-3 text-[12px] leading-snug text-ink-soft">
      <span className="font-semibold text-ink">Пунктир — {t.name}</span>
      {last ? `: на неделе с ${last.label} — ${formatWeekValue(t, last.value!)}.` : ': пока нет отметок.'} Масштаб у пунктира свой, сравнивай форму линий.
    </p>
  )
}

function History({ checks, zones }: { checks: SkinCheck[]; zones: Zone[] }) {
  const del = useDeleteCheck()
  if (!checks.length) return null
  return (
    <Section title="Все проверки">
      <ul className="divide-y divide-line">
        {checks.map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-3">
            <div className="w-16 shrink-0 font-display text-[22px] font-bold tabular-nums">{c.inflamed_count}</div>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium">{format(parseISO(c.checked_on), 'd MMMM yyyy', { locale: ru })}</div>
              <div className="truncate text-[12px] text-ink-faint">
                {[c.zones.map((z) => zoneLabel(z, zones)).join(', '), c.deep_nodules && 'узлы', c.new_scars && 'рубцы', c.note]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </div>
            </div>
            <button
              type="button"
              aria-label="Удалить проверку"
              disabled={del.isPending}
              onClick={() => confirm('Удалить эту проверку?') && del.mutate(c.id)}
              className="p-2 text-ink-faint"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  )
}
