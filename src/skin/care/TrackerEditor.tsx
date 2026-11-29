/** One editor sheet for every tracker kind: create from scratch or edit an existing one. */
import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Loader2, Plus, Trash2, X } from 'lucide-react'
import { useAddTrackers, useUpdateTracker } from '../hooks'
import { todayISO } from '../lib/dates'
import {
  DAILY,
  KIND_META,
  newId,
  normalizeSchedule,
  scheduleLabel,
  toJson,
  type ChoiceConfig,
  type ConfigByKind,
  type LastTimeConfig,
  type NumberConfig,
  type RoutineConfig,
  type ScaleConfig,
  type Tracker,
  type TrackerKind,
} from '../lib/trackers'
import { EmojiField, Field, ScheduleField, Segmented, Stepper } from '../components/fields'
import { Sheet } from '../components/Sheet'
import { ErrorNote } from '../components/ui'

export type EditorTarget = { type: 'create'; kind: TrackerKind } | { type: 'edit'; tracker: Tracker }

type Draft = { [K in TrackerKind]: { kind: K; cfg: ConfigByKind[K] } }[TrackerKind] & {
  name: string
  emoji: string
  interval_days: number | null
  details: string
}

const DEFAULT_CFG: ConfigByKind = {
  routine: { schedule: DAILY, steps: [] },
  check: {},
  number: { unit: '', step: 1, target: null },
  scale: { low: '', high: '' },
  choice: { options: [] },
  last_time: { action: 'Отметить' },
}

const DEFAULT_EMOJI: Record<TrackerKind, string> = { routine: '✨', check: '✅', number: '🔢', scale: '🌡️', choice: '🏷️', last_time: '🕒' }

function initial(target: EditorTarget): Draft {
  if (target.type === 'edit') {
    const t = target.tracker
    return { kind: t.kind, cfg: t.cfg, name: t.name, emoji: t.emoji ?? '', interval_days: t.interval_days, details: t.details ?? '' } as Draft
  }
  const k = target.kind
  return { kind: k, cfg: DEFAULT_CFG[k], name: '', emoji: DEFAULT_EMOJI[k], interval_days: k === 'last_time' ? 7 : null, details: '' } as Draft
}

/** Validates and cleans the draft; returns an error text or the config to save. */
function finish(d: Draft, today: string): { error: string } | { cfg: ConfigByKind[TrackerKind] } {
  if (!d.name.trim()) return { error: 'Дай название' }
  switch (d.kind) {
    case 'routine': {
      const all = [d.cfg.schedule, ...d.cfg.steps.map((s) => s.schedule)]
      if (all.some((s) => s?.type === 'weekdays' && s.days.length === 0)) return { error: 'В расписании не выбран ни один день' }
      return {
        cfg: {
          schedule: normalizeSchedule(d.cfg.schedule, today),
          steps: d.cfg.steps
            .map((s) => ({ ...s, name: s.name.trim(), schedule: s.schedule && normalizeSchedule(s.schedule, today) }))
            .filter((s) => s.name),
        },
      }
    }
    case 'choice': {
      const options = d.cfg.options.map((o) => ({ ...o, label: o.label.trim() })).filter((o) => o.label)
      return options.length ? { cfg: { options } } : { error: 'Добавь хотя бы один вариант' }
    }
    case 'number':
      return { cfg: { ...d.cfg, unit: d.cfg.unit.trim() } }
    case 'scale':
      return { cfg: { low: d.cfg.low.trim(), high: d.cfg.high.trim() } }
    case 'last_time':
      return { cfg: { action: d.cfg.action.trim() || 'Отметить' } }
    case 'check':
      return { cfg: {} }
  }
}

export function TrackerEditor({
  target,
  nextSortOrder,
  onClose,
  onArchive,
}: {
  target: EditorTarget
  nextSortOrder: number
  onClose: () => void
  onArchive?: (t: Tracker) => void
}) {
  const today = todayISO()
  const [d, setD] = useState<Draft>(() => initial(target))
  const [problem, setProblem] = useState<string | null>(null)
  const add = useAddTrackers()
  const update = useUpdateTracker()
  const busy = add.isPending || update.isPending
  const isRoutine = d.kind === 'routine'
  const editing = target.type === 'edit' ? target.tracker : null

  const save = () => {
    const res = finish(d, today)
    if ('error' in res) return setProblem(res.error)
    setProblem(null)
    const common = {
      name: d.name.trim(),
      emoji: d.emoji || null,
      config: toJson(res.cfg),
      interval_days: d.kind === 'last_time' ? d.interval_days : null,
      details: d.details.trim() || null,
    }
    if (editing) update.mutate({ id: editing.id, ...common }, { onSuccess: onClose })
    else add.mutate([{ ...common, kind: d.kind, sort_order: nextSortOrder }], { onSuccess: onClose })
  }

  const title = editing ? editing.name : isRoutine ? 'Новая рутина' : `Новый трекер · ${KIND_META[d.kind].label}`

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      footer={
        <div className="space-y-2">
          {problem && <p className="text-center text-[13px] font-medium text-coral">{problem}</p>}
          <ErrorNote error={add.error || update.error} />
          <div className="flex gap-2">
            {editing && onArchive && (
              <button type="button" onClick={() => onArchive(editing)} className="sk-btn-ghost py-3.5">
                Скрыть
              </button>
            )}
            <button type="button" disabled={busy} onClick={save} className="sk-btn flex-1 py-3.5">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Сохранить' : 'Добавить'}
            </button>
          </div>
        </div>
      }
    >
      <Field label="Название">
        <input
          className="sk-input"
          value={d.name}
          autoFocus={!editing}
          placeholder={isRoutine ? 'Утро, Вечер, Бритьё…' : KIND_META[d.kind].example}
          onChange={(e) => setD({ ...d, name: e.target.value })}
        />
      </Field>
      <Field label="Значок">
        <EmojiField value={d.emoji} onChange={(emoji) => setD({ ...d, emoji })} />
      </Field>
      {!isRoutine && (
        <p className="mt-3 text-[12px] text-ink-faint">
          Тип: <b className="text-ink-soft">{KIND_META[d.kind].label}</b> — {KIND_META[d.kind].hint.toLowerCase()}
        </p>
      )}

      {d.kind === 'routine' && <RoutineFields cfg={d.cfg} today={today} onChange={(cfg) => setD({ ...d, cfg })} />}
      {d.kind === 'number' && <NumberFields cfg={d.cfg} onChange={(cfg) => setD({ ...d, cfg })} />}
      {d.kind === 'scale' && <ScaleFields cfg={d.cfg} onChange={(cfg) => setD({ ...d, cfg })} />}
      {d.kind === 'choice' && <ChoiceFields cfg={d.cfg} onChange={(cfg) => setD({ ...d, cfg })} />}
      {d.kind === 'last_time' && (
        <LastTimeFields
          cfg={d.cfg}
          interval={d.interval_days}
          details={d.details}
          onChange={(cfg, interval_days, details) => setD({ ...d, cfg, interval_days, details })}
        />
      )}
      {d.kind === 'check' && <p className="mt-5 rounded-2xl bg-paper px-4 py-3 text-[13px] text-ink-soft">На «Сегодня» — одна строка с галочкой. В «Динамике» — % дней в неделю.</p>}
    </Sheet>
  )
}

// ── Routine ──────────────────────────────────────────────────────────────

function RoutineFields({ cfg, today, onChange }: { cfg: RoutineConfig; today: string; onChange: (c: RoutineConfig) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const [name, setName] = useState('')
  const steps = cfg.steps
  const setSteps = (s: RoutineConfig['steps']) => onChange({ ...cfg, steps: s })
  const move = (i: number, by: number) => {
    const next = [...steps]
    const [x] = next.splice(i, 1)
    next.splice(i + by, 0, x)
    setSteps(next)
  }
  const addStep = () => {
    if (!name.trim()) return
    setSteps([...steps, { id: newId(), name: name.trim(), schedule: null }])
    setName('')
  }

  return (
    <>
      <Field label="Когда">
        <ScheduleField value={cfg.schedule} today={today} onChange={(s) => onChange({ ...cfg, schedule: s ?? DAILY })} />
      </Field>
      <Field label="Шаги" hint="У шага может быть своё расписание: кислота раз в 4 дня, ретиноид через день. В другие дни шаг не показывается.">
        <ul className="space-y-2">
          {steps.map((s, i) => {
            const expanded = open === s.id
            return (
              <li key={s.id} className="rounded-2xl bg-paper p-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label={`Шаг ${i + 1}`}
                    value={s.name}
                    onChange={(e) => setSteps(steps.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)))}
                    className="min-w-0 flex-1 rounded-xl bg-transparent px-2.5 py-2 text-base outline-none focus:bg-card"
                  />
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : s.id)}
                    className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-semibold ${s.schedule ? 'bg-peach text-ink' : 'text-ink-faint'}`}
                  >
                    {s.schedule ? scheduleLabel(s.schedule) : 'всегда'}
                    <ChevronDown className={`h-3.5 w-3.5 transition ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                {expanded && (
                  <div className="space-y-3 px-1.5 pb-1.5 pt-2">
                    <ScheduleField inherit value={s.schedule} today={today} onChange={(sch) => setSteps(steps.map((x) => (x.id === s.id ? { ...x, schedule: sch } : x)))} />
                    <div className="flex items-center gap-1">
                      <IconBtn label="Выше" disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn label="Ниже" disabled={i === steps.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown className="h-4 w-4" />
                      </IconBtn>
                      <button type="button" onClick={() => setSteps(steps.filter((x) => x.id !== s.id))} className="ml-auto flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-coral">
                        <Trash2 className="h-4 w-4" /> Удалить шаг
                      </button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <AddRow value={name} onChange={setName} onAdd={addStep} placeholder={steps.length ? 'Ещё шаг' : 'Умывание, крем, SPF…'} label="Добавить шаг" />
      </Field>
    </>
  )
}

// ── Other kinds ──────────────────────────────────────────────────────────

function NumberFields({ cfg, onChange }: { cfg: NumberConfig; onChange: (c: NumberConfig) => void }) {
  const [targetText, setTargetText] = useState(cfg.target?.toString().replace('.', ',') ?? '')
  return (
    <>
      <Field label="Единица">
        <input className="sk-input" value={cfg.unit} placeholder="ч, стак., шт" onChange={(e) => onChange({ ...cfg, unit: e.target.value })} />
      </Field>
      <Field label="Шаг кнопок ±" hint="Дробный шаг — для измерений вроде часов сна: «+» начнёт с прошлого значения.">
        <Segmented
          value={String(cfg.step) as '1' | '0.5' | '0.1'}
          options={[
            ['1', '1'],
            ['0.5', '0,5'],
            ['0.1', '0,1'],
          ]}
          onChange={(v) => onChange({ ...cfg, step: Number(v) })}
        />
      </Field>
      <Field label="Цель (по желанию)" hint="Когда достигнута, счётчик подсветится зелёным.">
        <input
          className="sk-input"
          inputMode="decimal"
          value={targetText}
          placeholder="напр. 8"
          onChange={(e) => {
            setTargetText(e.target.value)
            const n = Number(e.target.value.replace(',', '.'))
            onChange({ ...cfg, target: e.target.value.trim() && Number.isFinite(n) && n > 0 ? n : null })
          }}
        />
      </Field>
    </>
  )
}

function ScaleFields({ cfg, onChange }: { cfg: ScaleConfig; onChange: (c: ScaleConfig) => void }) {
  return (
    <Field label="Подписи краёв" hint="1 — левый край, 5 — правый.">
      <div className="grid grid-cols-2 gap-2">
        <input className="sk-input" value={cfg.low} placeholder="1 — спокойно" onChange={(e) => onChange({ ...cfg, low: e.target.value })} />
        <input className="sk-input" value={cfg.high} placeholder="5 — на пределе" onChange={(e) => onChange({ ...cfg, high: e.target.value })} />
      </div>
    </Field>
  )
}

function ChoiceFields({ cfg, onChange }: { cfg: ChoiceConfig; onChange: (c: ChoiceConfig) => void }) {
  const [label, setLabel] = useState('')
  const addOption = () => {
    if (!label.trim()) return
    onChange({ options: [...cfg.options, { id: newId(), label: label.trim() }] })
    setLabel('')
  }
  return (
    <Field label="Варианты" hint="Переименование сохраняет историю: отметки привязаны к варианту, а не к тексту.">
      <ul className="space-y-1.5">
        {cfg.options.map((o, i) => (
          <li key={o.id} className="flex items-center gap-1 rounded-2xl bg-paper pl-1.5 pr-1">
            <input
              aria-label={`Вариант ${i + 1}`}
              value={o.label}
              onChange={(e) => onChange({ options: cfg.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
              className="min-w-0 flex-1 rounded-xl bg-transparent px-2.5 py-2.5 text-base outline-none focus:bg-card"
            />
            <IconBtn label={`Удалить «${o.label}»`} onClick={() => onChange({ options: cfg.options.filter((x) => x.id !== o.id) })}>
              <X className="h-4 w-4" />
            </IconBtn>
          </li>
        ))}
      </ul>
      <AddRow value={label} onChange={setLabel} onAdd={addOption} placeholder="Новый вариант" label="Добавить вариант" />
    </Field>
  )
}

function LastTimeFields({
  cfg,
  interval,
  details,
  onChange,
}: {
  cfg: LastTimeConfig
  interval: number | null
  details: string
  onChange: (c: LastTimeConfig, interval: number | null, details: string) => void
}) {
  return (
    <>
      <Field label="Текст кнопки">
        <input className="sk-input" value={cfg.action === 'Отметить' ? '' : cfg.action} placeholder="Отметить" onChange={(e) => onChange({ action: e.target.value }, interval, details)} />
      </Field>
      <Field label="Напоминание" hint="Карточка покраснеет, когда пройдёт столько дней.">
        <Segmented
          value={interval == null ? 'off' : 'on'}
          options={[
            ['off', 'Без напоминания'],
            ['on', 'Напоминать'],
          ]}
          onChange={(v) => onChange(cfg, v === 'off' ? null : (interval ?? 7), details)}
        />
        {interval != null && (
          <div className="mt-3 flex items-center justify-between">
            <span className="text-[14px] text-ink-soft">через</span>
            <Stepper label="Напоминание" value={interval} min={1} max={365} suffix="дн." onChange={(n) => onChange(cfg, n, details)} />
          </div>
        )}
      </Field>
      <Field label="Детали (по желанию)">
        <input className="sk-input" value={details} placeholder="Модель прибора, режим, срок годности…" onChange={(e) => onChange(cfg, interval, e.target.value)} />
      </Field>
    </>
  )
}

// ── Bits ─────────────────────────────────────────────────────────────────

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft disabled:opacity-30">
      {children}
    </button>
  )
}

function AddRow({ value, onChange, onAdd, placeholder, label }: { value: string; onChange: (v: string) => void; onAdd: () => void; placeholder: string; label: string }) {
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onAdd()
      }}
    >
      <input className="sk-input py-2.5" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="submit" disabled={!value.trim()} aria-label={label} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-paper disabled:opacity-40">
        <Plus className="h-5 w-5" />
      </button>
    </form>
  )
}
