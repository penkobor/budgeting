import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { ru } from 'date-fns/locale'
import { Flag, Loader2, Trash2 } from 'lucide-react'
import { useAddNote, useDeleteNote, useNotes, useSettings } from '../hooks'
import { todayISO, zoneLabel } from '../lib/logic'
import { Chip, ErrorNote, PageHeader, Section, Spinner } from '../components/ui'

export function JournalPage() {
  const notes = useNotes()
  const add = useAddNote()
  const del = useDeleteNote()
  const { settings } = useSettings()
  const [body, setBody] = useState('')
  const [zone, setZone] = useState<string | null>(null)
  const [isChange, setIsChange] = useState(true)
  const [date, setDate] = useState(todayISO())

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    add.mutate(
      { body: body.trim(), zone, is_change: isChange, noted_on: date },
      {
        onSuccess: () => {
          setBody('')
          setZone(null)
          setDate(todayISO())
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader kicker="по ситуации" title="Заметки" />
      <ErrorNote error={notes.error} />

      <Section hint="Новый крем, воск для волос, натирающий ремешок шлема — запиши, если высыпания повторяются в одной зоне. Меняй по одному фактору за раз.">
        <form onSubmit={submit} className="space-y-4">
          <textarea
            className="sk-input min-h-[88px] resize-none"
            placeholder="Что изменилось?"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {settings.zones
              .filter((z) => !z.hidden)
              .map((z) => (
                <Chip key={z.id} on={zone === z.id} onClick={() => setZone(zone === z.id ? null : z.id)}>
                  {z.label}
                </Chip>
              ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
              <input
                type="checkbox"
                checked={isChange}
                onChange={(e) => setIsChange(e.target.checked)}
                className="h-5 w-5 accent-[rgb(var(--coral))]"
              />
              Метка на графике
            </label>
            <input
              type="date"
              value={date}
              max={todayISO()}
              onChange={(e) => setDate(e.target.value || todayISO())}
              className="rounded-full border border-line bg-paper px-3 py-2 text-base text-ink"
            />
          </div>
          <button type="submit" disabled={add.isPending || !body.trim()} className="sk-btn w-full">
            {add.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Записать
          </button>
          <div className="empty:hidden">
            <ErrorNote error={add.error} />
          </div>
        </form>
      </Section>

      {notes.isLoading ? (
        <Spinner />
      ) : (
        (notes.data?.length ?? 0) > 0 && (
          <Section title="Журнал">
            <ul className="divide-y divide-line">
              {notes.data!.map((n) => (
                <li key={n.id} className="flex gap-3 py-3.5">
                  <div className="w-14 shrink-0 pt-0.5 text-[12px] tabular-nums text-ink-faint">
                    {format(parseISO(n.noted_on), 'd MMM', { locale: ru })}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="whitespace-pre-wrap text-[14px] leading-snug">{n.body}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-faint">
                      {n.is_change && (
                        <span className="inline-flex items-center gap-1 font-semibold text-coral">
                          <Flag className="h-3 w-3" /> на графике
                        </span>
                      )}
                      {n.zone && <span>{zoneLabel(n.zone, settings.zones)}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Удалить заметку"
                    disabled={del.isPending}
                    onClick={() => confirm('Удалить заметку?') && del.mutate(n.id)}
                    className="self-start p-1.5 text-ink-faint"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )
      )}
    </div>
  )
}
