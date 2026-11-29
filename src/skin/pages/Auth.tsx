import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { BRAND } from '../brand'

/** Same Supabase account as the budget app; a session from there is picked up automatically. */
export function SkinAuth() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'password' | 'magic'>('password')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr(null); setMsg(null)
    try {
      if (mode === 'password') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: window.location.origin + window.location.pathname },
        })
        if (error) throw error
        setMsg('Ссылка для входа отправлена на почту.')
      }
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Не получилось войти')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <img src="favicon.svg" alt="" className="mb-6 h-20 w-20 rounded-[22px] shadow-puff" />
      <h1 className="font-display text-[34px] font-bold leading-[1.02] tracking-tight">{BRAND.name}</h1>
      <p className="mt-3 text-[15px] text-ink-soft">{BRAND.tagline}. Вход тем же аккаунтом, что и в Budget.</p>

      <form onSubmit={submit} className="mt-8 space-y-3">
        <input
          className="sk-input"
          type="email"
          required
          placeholder="Почта"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {mode === 'password' && (
          <input
            className="sk-input"
            type="password"
            required
            minLength={6}
            placeholder="Пароль"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        <button type="submit" disabled={busy} className="sk-btn w-full py-4 text-[15px]">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === 'password' ? 'Войти' : 'Прислать ссылку'}
        </button>
      </form>

      {msg && <p className="mt-4 rounded-2xl bg-sage-soft px-4 py-3 text-sm text-ink">{msg}</p>}
      {err && <p className="mt-4 rounded-2xl bg-peach px-4 py-3 text-sm text-ink">{err}</p>}

      <button
        type="button"
        onClick={() => setMode(mode === 'password' ? 'magic' : 'password')}
        className="mt-6 self-start text-sm font-medium text-ink-soft underline decoration-line underline-offset-4"
      >
        {mode === 'password' ? 'Войти по ссылке на почту' : 'Войти с паролем'}
      </button>
    </div>
  )
}
