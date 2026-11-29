import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { isMissingSchemaError } from '../hooks'

export function PageHeader({ kicker, title, right }: { kicker?: string; title: string; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-1 pb-5 pt-2">
      <div>
        {kicker && <div className="sk-title mb-1.5">{kicker}</div>}
        <h1 className="font-display text-[28px] font-bold leading-[1.05] tracking-tight">{title}</h1>
      </div>
      {right}
    </header>
  )
}

export function Section({
  title,
  hint,
  action,
  children,
  className = '',
}: {
  title?: string
  hint?: ReactNode
  /** small control on the right of the title, e.g. a «Настроить» link */
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`sk-card p-5 ${className}`}>
      {(title || hint || action) && (
        <div className="mb-4">
          <div className="flex min-h-[20px] items-center justify-between gap-3">
            {title && <h2 className="sk-title">{title}</h2>}
            {action}
          </div>
          {hint && <p className="mt-1.5 text-[13px] leading-snug text-ink-soft">{hint}</p>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Quiet text action for a Section header. */
export function SectionLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="-my-2 -mr-2 rounded-full px-2 py-2 text-[13px] font-medium text-ink-faint active:text-ink">
      {children}
    </Link>
  )
}

export function Spinner() {
  return (
    <div className="grid place-items-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-ink-faint" />
    </div>
  )
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  const missing = isMissingSchemaError(error)
  return (
    <div className="rounded-2xl border border-coral/30 bg-peach/60 px-4 py-3 text-sm text-ink">
      {missing ? (
        <>
          <b>База ещё не обновлена.</b> Примени миграции <code className="text-xs">supabase/migrations/20261129_skin_*.sql</code>{' '}
          к проекту Supabase.
        </>
      ) : (
        <>Не получилось: {error instanceof Error ? error.message : String(error)}</>
      )}
    </div>
  )
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`sk-chip ${on ? 'sk-chip-on' : ''}`}>
      {children}
    </button>
  )
}

export function Warning({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-amber/40 bg-amber/10 px-4 py-3 text-[13px] leading-snug text-ink">{children}</div>
  )
}
