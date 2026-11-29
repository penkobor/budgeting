import { useEffect } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { CalendarCheck, LineChart, NotebookPen, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { Spinner } from './components/ui'
import { SkinAuth } from './pages/Auth'
import { TodayPage } from './pages/Today'
import { ProgressPage } from './pages/Progress'
import { JournalPage } from './pages/Journal'
import { CarePage } from './pages/Care'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 } },
})

const TABS = [
  { to: '/', label: 'Сегодня', icon: CalendarCheck },
  { to: '/progress', label: 'Динамика', icon: LineChart },
  { to: '/journal', label: 'Заметки', icon: NotebookPen },
  { to: '/care', label: 'Уход', icon: Sparkles },
] as const

function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  useEffect(() => {
    // Braces matter: newer Chrome returns a Promise from scrollTo, and React would
    // treat a returned value as the effect's cleanup function.
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <div className="mx-auto min-h-screen max-w-md px-4 pb-32 pt-[max(1rem,env(safe-area-inset-top))]">
      {children}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        aria-label="Разделы"
      >
        <div className="flex justify-between rounded-full border border-line bg-card/90 p-1.5 shadow-puff backdrop-blur-xl">
          {TABS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-0.5 rounded-full py-2 text-[11px] font-semibold transition ${
                  isActive ? 'bg-ink text-paper' : 'text-ink-faint'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

function Gate() {
  const { session, loading } = useAuth()
  if (loading) return <Spinner />
  if (!session) return <SkinAuth />
  return (
    <Shell>
      <Routes>
        <Route index element={<TodayPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/journal" element={<JournalPage />} />
        <Route path="/care" element={<CarePage email={session.user.email ?? ''} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}

export function SkinApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <HashRouter>
          <Gate />
        </HashRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}
