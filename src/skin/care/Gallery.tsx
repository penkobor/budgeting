/** «Что добавить»: researched templates first, a blank tracker of any kind last. */
import { useState } from 'react'
import { Check, ChevronRight, Loader2, Plus } from 'lucide-react'
import { useAddTrackers } from '../hooks'
import { todayISO } from '../lib/dates'
import { KIND_META, type Tracker, type TrackerKind } from '../lib/trackers'
import { TEMPLATE_GROUPS, fromTemplate, type Template } from '../lib/templates'
import { Sheet } from '../components/Sheet'
import { ErrorNote } from '../components/ui'

const CUSTOM_KINDS: TrackerKind[] = ['check', 'number', 'scale', 'choice', 'last_time']

export function Gallery({
  mode,
  trackers,
  onCustom,
  onClose,
}: {
  mode: 'routine' | 'tracker'
  trackers: Tracker[]
  onCustom: (kind: TrackerKind) => void
  onClose: () => void
}) {
  const add = useAddTrackers()
  const [adding, setAdding] = useState<string | null>(null)
  const today = todayISO()
  const have = new Set(trackers.filter((t) => !t.archived).map((t) => t.name.toLowerCase()))
  const groups = TEMPLATE_GROUPS.filter((g) => (mode === 'routine' ? g.title === 'Рутины' : g.title !== 'Рутины'))
  const nextOrder = trackers.reduce((m, t) => Math.max(m, t.sort_order + 1), 0)

  const addTemplate = (tpl: Template) => {
    setAdding(tpl.key)
    add.mutate([fromTemplate(tpl, today, nextOrder)], { onSettled: () => setAdding(null) })
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={mode === 'routine' ? 'Добавить рутину' : 'Что ещё отмечать'}>
      <p className="text-[13px] leading-snug text-ink-soft">
        {mode === 'routine'
          ? 'Готовые наборы шагов — после добавления можно поменять всё: шаги, порядок, дни.'
          : 'Отметки появятся на «Сегодня», а в «Динамике» их можно наложить на график прыщей. Меняй один фактор за раз.'}
      </p>
      <div className="mt-3 empty:hidden">
        <ErrorNote error={add.error} />
      </div>

      {groups.map((g) => (
        <div key={g.title} className="mt-5">
          {mode === 'tracker' && <h3 className="sk-title mb-2">{g.title}</h3>}
          <ul className="space-y-1.5">
            {g.items.map((tpl) => {
              const exists = have.has(tpl.name.toLowerCase())
              return (
                <li key={tpl.key} className="flex items-center gap-3 rounded-2xl bg-paper py-2 pl-3 pr-1.5">
                  <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-card text-[20px]">
                    {tpl.emoji}
                  </span>
                  <div className="min-w-0 flex-1 py-1">
                    <div className="text-[15px] font-semibold leading-snug">{tpl.name}</div>
                    <div className="text-[12px] leading-snug text-ink-faint">
                      {tpl.kind === 'routine' ? tpl.steps.map((s) => (typeof s === 'string' ? s : s[0])).join(' · ') : KIND_META[tpl.kind].label}
                      {tpl.why && <span className="block text-ink-soft">{tpl.why}</span>}
                    </div>
                  </div>
                  {exists ? (
                    <span className="flex h-11 shrink-0 items-center gap-1 px-2 text-[12px] font-semibold text-sage">
                      <Check className="h-4 w-4" /> есть
                    </span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Добавить «${tpl.name}»`}
                      disabled={adding !== null}
                      onClick={() => addTemplate(tpl)}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-paper disabled:opacity-50"
                    >
                      {adding === tpl.key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-5 w-5" />}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}

      <div className="mt-6">
        <h3 className="sk-title mb-2">Свой вариант</h3>
        {mode === 'routine' ? (
          <CustomButton title="Пустая рутина" sub="Свои шаги и расписание" onClick={() => onCustom('routine')} />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {CUSTOM_KINDS.map((k) => (
              <CustomButton key={k} title={KIND_META[k].label} sub={KIND_META[k].example} onClick={() => onCustom(k)} />
            ))}
          </div>
        )}
      </div>
    </Sheet>
  )
}

function CustomButton({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[64px] w-full items-center gap-2 rounded-2xl border border-dashed border-line px-3.5 py-3 text-left active:bg-paper">
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-semibold">{title}</div>
        <div className="truncate text-[12px] text-ink-faint">{sub}</div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint" />
    </button>
  )
}
