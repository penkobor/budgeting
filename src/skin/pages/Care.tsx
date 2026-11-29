import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import { ru } from 'date-fns/locale'
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronRight, LogOut, Plus, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/lib/db.types'
import {
  useAddTreatment,
  useDeleteTracker,
  useDeleteTreatment,
  useReorderTrackers,
  useSaveSettings,
  useSettings,
  useTrackers,
  useTreatments,
  useUpdateTracker,
  useUpdateTreatment,
} from '../hooks'
import { TREATMENT_EVAL_WEEKS, isTreatmentCurrent, todayISO, treatmentProgress, type Zone } from '../lib/logic'
import { KIND_META, newId, stepsDue, trackerSummary, type Tracker, type TrackerKind } from '../lib/trackers'
import { TrackerEditor, type EditorTarget } from '../care/TrackerEditor'
import { Gallery } from '../care/Gallery'
import { Stepper } from '../components/fields'
import { ErrorNote, PageHeader, Section, Spinner } from '../components/ui'

export function CarePage({ email }: { email: string }) {
  const trackers = useTrackers()
  const update = useUpdateTracker()
  const [params, setParams] = useSearchParams()
  const [editor, setEditor] = useState<EditorTarget | null>(null)
  const gallery = params.get('add') === 'routine' ? 'routine' : params.get('add') === 'tracker' ? 'tracker' : null
  const setGallery = (m: 'routine' | 'tracker' | null) => setParams(m ? { add: m } : {}, { replace: true })

  const all = trackers.data ?? []
  const routines = all.filter((t) => !t.archived && t.kind === 'routine')
  const others = all.filter((t) => !t.archived && t.kind !== 'routine')
  const archived = all.filter((t) => t.archived)
  const nextOrder = all.reduce((m, t) => Math.max(m, t.sort_order + 1), 0)

  const archive = (t: Tracker) => {
    update.mutate({ id: t.id, archived: true })
    setEditor(null)
  }

  return (
    <div className="space-y-4">
      <PageHeader kicker="настройка" title="Уход" />
      <ErrorNote error={trackers.error || update.error} />
      {trackers.isLoading ? (
        <Spinner />
      ) : (
        <>
          <TrackerSection
            title="Рутины"
            hint="Отмечаются одним тапом на «Сегодня». Своё расписание у рутины и у каждого шага: «по будням», «через день», «пн и чт»."
            items={routines}
            all={all}
            addLabel="Добавить рутину"
            onAdd={() => setGallery('routine')}
            onEdit={(t) => setEditor({ type: 'edit', tracker: t })}
          />
          <Treatments />
          <TrackerSection
            title="Трекеры"
            hint="Всё, что хочется сравнить с кожей: сон, стресс, еда, SPF, шлем. История — в «Динамике»."
            items={others}
            all={all}
            addLabel="Добавить трекер"
            onAdd={() => setGallery('tracker')}
            onEdit={(t) => setEditor({ type: 'edit', tracker: t })}
          />
          {archived.length > 0 && <Archived items={archived} />}
          <CheckSettings />
          <Evidence />
          <Section title="Аккаунт">
            <div className="text-[14px] text-ink-soft">{email}</div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="../" className="sk-btn-ghost">
                Budget <ArrowUpRight className="h-4 w-4" />
              </a>
              <button type="button" onClick={() => supabase.auth.signOut()} className="sk-btn-ghost">
                <LogOut className="h-4 w-4" /> Выйти
              </button>
            </div>
            <p className="mt-3 text-[12px] text-ink-faint">Выход действует и на Budget: аккаунт общий.</p>
          </Section>
        </>
      )}

      {gallery && (
        <Gallery
          mode={gallery}
          trackers={all}
          onClose={() => setGallery(null)}
          onCustom={(kind: TrackerKind) => {
            setGallery(null)
            setEditor({ type: 'create', kind })
          }}
        />
      )}
      {editor && <TrackerEditor key={editor.type === 'edit' ? editor.tracker.id : editor.kind} target={editor} nextSortOrder={nextOrder} onClose={() => setEditor(null)} onArchive={archive} />}
    </div>
  )
}

// ── Tracker lists ────────────────────────────────────────────────────────

function TrackerSection({
  title,
  hint,
  items,
  all,
  addLabel,
  onAdd,
  onEdit,
}: {
  title: string
  hint: string
  items: Tracker[]
  all: Tracker[]
  addLabel: string
  onAdd: () => void
  onEdit: (t: Tracker) => void
}) {
  const reorder = useReorderTrackers()
  const [sorting, setSorting] = useState(false)
  const today = todayISO()

  /** Swap within this section, keep everyone else's relative order. */
  const move = (i: number, by: number) => {
    const ids = items.map((t) => t.id)
    ;[ids[i], ids[i + by]] = [ids[i + by], ids[i]]
    const inSection = new Set(ids)
    let k = 0
    const full = [...all].sort((a, b) => a.sort_order - b.sort_order).map((t) => (inSection.has(t.id) ? ids[k++] : t.id))
    reorder.mutate(full)
  }

  return (
    <Section
      title={title}
      hint={hint}
      action={
        items.length > 1 ? (
          <button type="button" onClick={() => setSorting(!sorting)} className="-my-2 -mr-2 rounded-full px-2 py-2 text-[13px] font-medium text-ink-faint">
            {sorting ? 'Готово' : 'Порядок'}
          </button>
        ) : undefined
      }
    >
      <ul className="space-y-2">
        {items.map((t, i) => (
          <li key={t.id} className="flex items-center gap-1 rounded-2xl bg-paper">
            <button type="button" disabled={sorting} onClick={() => onEdit(t)} className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-card text-[20px]">
                {t.emoji ?? '•'}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{t.name}</div>
                <div className="truncate text-[12px] text-ink-faint">{trackerSummary(t)}</div>
                {t.kind === 'routine' && t.cfg.steps.length > 0 && (
                  <div className="truncate text-[12px] text-ink-soft">
                    сегодня: {stepsDue(t.cfg, today).map((s) => s.name).join(' · ') || 'без шагов'}
                  </div>
                )}
              </div>
            </button>
            {sorting ? (
              <div className="flex shrink-0 pr-1">
                <IconBtn label="Выше" disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)}>
                  <ArrowUp className="h-4 w-4" />
                </IconBtn>
                <IconBtn label="Ниже" disabled={i === items.length - 1 || reorder.isPending} onClick={() => move(i, 1)}>
                  <ArrowDown className="h-4 w-4" />
                </IconBtn>
              </div>
            ) : (
              <ChevronRight className="mr-3 h-4 w-4 shrink-0 text-ink-faint" />
            )}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onAdd} className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-[14px] font-semibold text-ink-soft active:bg-paper">
        <Plus className="h-4 w-4" /> {addLabel}
      </button>
      <div className="mt-3 empty:hidden">
        <ErrorNote error={reorder.error} />
      </div>
    </Section>
  )
}

function Archived({ items }: { items: Tracker[] }) {
  const update = useUpdateTracker()
  const del = useDeleteTracker()
  return (
    <section className="sk-card px-5 py-4">
      <details>
        <summary className="flex min-h-[32px] cursor-pointer items-center text-[13px] font-medium text-ink-soft">Скрытые ({items.length})</summary>
        <p className="mt-2 text-[12px] text-ink-faint">Скрытые не показываются на «Сегодня», но их история остаётся.</p>
        <ul className="mt-2 divide-y divide-line">
          {items.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
              <span className="min-w-0 truncate">
                {t.emoji} {t.name} <span className="text-[12px] text-ink-faint">· {KIND_META[t.kind].label}</span>
              </span>
              <span className="flex shrink-0 gap-1">
                <button type="button" onClick={() => update.mutate({ id: t.id, archived: false })} className="min-h-[44px] rounded-full px-2.5 text-[13px] font-semibold text-ink-soft">
                  вернуть
                </button>
                <button
                  type="button"
                  onClick={() => confirm(`Удалить «${t.name}» и всю его историю? Это нельзя отменить.`) && del.mutate(t.id)}
                  className="min-h-[44px] rounded-full px-2.5 text-[13px] text-coral"
                >
                  удалить
                </button>
              </span>
            </li>
          ))}
        </ul>
        <div className="empty:hidden">
          <ErrorNote error={update.error || del.error} />
        </div>
      </details>
    </section>
  )
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="grid h-11 w-11 place-items-center rounded-full text-ink-soft disabled:opacity-30">
      {children}
    </button>
  )
}

// ── Treatments ───────────────────────────────────────────────────────────

function Treatments() {
  const today = todayISO()
  const treatments = useTreatments()
  const add = useAddTreatment()
  const update = useUpdateTreatment()
  const del = useDeleteTreatment()
  const [name, setName] = useState('')
  const [started, setStarted] = useState(today)
  const active = (treatments.data ?? []).filter((t) => isTreatmentCurrent(t, today))
  const past = (treatments.data ?? []).filter((t) => !isTreatmentCurrent(t, today))

  return (
    <Section
      title="Средство от акне"
      hint={`Отмечается на «Сегодня» отдельно, с таймлайном: первые изменения через 6–8 недель, оценка — к ${TREATMENT_EVAL_WEEKS} неделе. Шагом рутины его добавлять не нужно.`}
    >
      <ErrorNote error={treatments.error} />
      <ul className="space-y-2">
        {active.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold">{t.name}</div>
              <div className="text-[12px] text-ink-faint">
                с {format(parseISO(t.started_on), 'd MMMM', { locale: ru })} · неделя {treatmentProgress(t.started_on, today).week}
              </div>
            </div>
            <button type="button" onClick={() => confirm(`Закончить «${t.name}» сегодня?`) && update.mutate({ id: t.id, ended_on: today })} className="sk-btn-ghost shrink-0 px-3 py-2 text-[13px]">
              Закончил
            </button>
          </li>
        ))}
      </ul>

      <form
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          add.mutate({ name: name.trim(), started_on: started }, { onSuccess: () => { setName(''); setStarted(today) } })
        }}
      >
        <input className="sk-input" placeholder="Название, напр. Адапален 0,1%" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex items-center gap-2">
          <label className="flex flex-1 items-center gap-2 text-[13px] text-ink-soft">
            начал
            <input type="date" value={started} max={today} onChange={(e) => setStarted(e.target.value || today)} className="min-w-0 flex-1 rounded-full border border-line bg-paper px-3 py-2 text-base text-ink" />
          </label>
          <button type="submit" disabled={add.isPending || !name.trim()} className="sk-btn px-4 py-2.5">
            Добавить
          </button>
        </div>
      </form>

      {past.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-[13px] font-medium text-ink-soft">Раньше ({past.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {past.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate">
                  {t.name}{' '}
                  <span className="text-ink-faint">
                    {format(parseISO(t.started_on), 'd.MM.yy')} – {t.ended_on ? format(parseISO(t.ended_on), 'd.MM.yy') : '…'}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <button type="button" onClick={() => update.mutate({ id: t.id, ended_on: null })} className="min-h-[44px] px-2 text-ink-soft underline underline-offset-2">
                    вернуть
                  </button>
                  <button type="button" onClick={() => confirm(`Удалить «${t.name}» вместе с отметками на графике?`) && del.mutate(t.id)} className="min-h-[44px] px-2 text-ink-faint">
                    удалить
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="mt-3 empty:hidden">
        <ErrorNote error={add.error || update.error || del.error} />
      </div>
    </Section>
  )
}

// ── Weekly check settings ────────────────────────────────────────────────

function CheckSettings() {
  const { settings, isLoading } = useSettings()
  const save = useSaveSettings()
  const [every, setEvery] = useState<number | null>(null)
  const [label, setLabel] = useState('')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  if (isLoading) return null

  const shownEvery = every ?? settings.checkEveryDays
  const setInterval_ = (n: number) => {
    setEvery(n)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => save.mutate({ check_every_days: n }, { onSettled: () => setEvery(null) }), 600)
  }
  const saveZones = (zones: Zone[]) => save.mutate({ zones: zones as unknown as Json })
  const visible = settings.zones.filter((z) => !z.hidden)
  const addZone = () => {
    const text = label.trim()
    if (!text) return
    const hidden = settings.zones.find((z) => z.hidden && z.label.toLowerCase() === text.toLowerCase())
    saveZones(hidden ? settings.zones.map((z) => (z === hidden ? { id: z.id, label: z.label } : z)) : [...settings.zones, { id: newId(), label: text }])
    setLabel('')
  }

  return (
    <Section title="Проверка" hint="Подсчёт воспалённых прыщей — главная линия на графике. Удалённая зона остаётся в старых проверках.">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[14px]">Напоминать каждые</span>
        <Stepper label="Интервал проверки" value={shownEvery} min={1} max={60} suffix="дн." onChange={setInterval_} />
      </div>
      <div className="mt-5 text-[13px] font-semibold text-ink-soft">Зоны</div>
      <div className="mt-2 flex flex-wrap gap-2">
        {visible.map((z) => (
          <span key={z.id} className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-line pl-3.5 pr-1 text-sm text-ink-soft">
            {z.label}
            <button
              type="button"
              aria-label={`Убрать зону «${z.label}»`}
              disabled={visible.length <= 1}
              onClick={() => saveZones(settings.zones.map((x) => (x.id === z.id ? { ...x, hidden: true } : x)))}
              className="grid h-8 w-8 place-items-center rounded-full text-ink-faint disabled:opacity-30"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          addZone()
        }}
      >
        <input className="sk-input py-2.5" placeholder="Своя зона: виски, ягодицы…" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button type="submit" disabled={!label.trim() || save.isPending} aria-label="Добавить зону" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-paper disabled:opacity-40">
          <Plus className="h-5 w-5" />
        </button>
      </form>
      <div className="mt-3 empty:hidden">
        <ErrorNote error={save.error} />
      </div>
    </Section>
  )
}

// ── Evidence ─────────────────────────────────────────────────────────────

function Evidence() {
  const rows = [
    ['Основа лечения', 'Бензоилпероксид и наружные ретиноиды (адапален) — сильные рекомендации AAD 2024. Комбинация средств работает лучше одного.'],
    ['Мягкий уход', 'Мягкое умывание утром, вечером и после пота; некомедогенные крем и SPF. Выдавливание повышает риск рубцов.'],
    ['Еда', 'Сладкое и продукты с высоким гликемическим индексом умеренно связаны с акне, есть и рандомизированные исследования. По молочке данные противоречивы.'],
    ['Трение и средства для волос', 'Ремешки, шлемы и кепки дают высыпания в местах контакта. Воски и помады — у линии роста волос; после отмены проходит за 4–6 недель.'],
    ['Сон и стресс', 'В сессию акне у студентов в среднем хуже; со сном связь видна в небольших наблюдениях. Причинность не доказана.'],
    ['Наволочка, полотенце, LED', 'Чистое полотенце — разумный совет; по наволочке данных мало. Домашний LED помогал в небольших исследованиях при лёгком акне.'],
  ] as const
  return (
    <Section title="Что работает" hint="Меняй один фактор за раз и смотри на график 4–6 недель.">
      <ul className="space-y-3">
        {rows.map(([h, b]) => (
          <li key={h}>
            <div className="text-[14px] font-semibold">{h}</div>
            <div className="mt-0.5 text-[13px] leading-snug text-ink-soft">{b}</div>
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded-2xl bg-peach/70 px-4 py-3 text-[13px] leading-snug">
        Глубокие болезненные узлы или рубцы — повод записаться к дерматологу сразу, не дожидаясь 12 недель.
      </p>
    </Section>
  )
}
