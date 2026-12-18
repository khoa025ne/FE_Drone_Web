import React, { useState } from 'react'
import { KeyRound, LogOut, ShieldCheck, Wifi, WifiOff } from 'lucide-react'
import { Input } from '@/components/arc/input/input'
import { useAuthStore } from '@/store/authStore'
import { IS_TOMMY_STANDALONE } from './tommyClient'
import { useTommyStore } from './tommyStore'

interface TommyLiveAuthBarProps {
  compact?: boolean
}

export function TommyLiveAuthBar({ compact = false }: TommyLiveAuthBarProps) {
  // Tommy V2 Section 2: Integrated RoadGuard web NEVER displays secondary password login bar.
  if (!IS_TOMMY_STANDALONE) {
    return null
  }
  const webUser = useAuthStore((s) => s.user)
  const backendOnline = useTommyStore((s) => s.backendOnline)
  const sessionToken = useTommyStore((s) => s.sessionToken)
  const tommyUser = useTommyStore((s) => s.tommyUser)
  const quota = useTommyStore((s) => s.quota)
  const authLoading = useTommyStore((s) => s.authLoading)
  const authError = useTommyStore((s) => s.authError)
  const loginLive = useTommyStore((s) => s.loginLive)
  const logoutLive = useTommyStore((s) => s.logoutLive)
  const checkHealth = useTommyStore((s) => s.checkHealth)

  const [openForm, setOpenForm] = useState(false)
  const [email, setEmail] = useState(webUser?.email || '')
  const [password, setPassword] = useState('')

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return
    const ok = await loginLive(email.trim(), password)
    if (ok) {
      setPassword('')
      setOpenForm(false)
    }
  }

  if (sessionToken && tommyUser) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate font-medium text-[var(--foreground)]">{tommyUser.displayName}</span>
          <span className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
            {tommyUser.role}
          </span>
          {quota && !compact && (
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {quota.remaining}/{quota.daily_limit} lượt hôm nay
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void logoutLive()}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--foreground)] transition-colors"
        >
          <LogOut className="h-3 w-3" />
          <span>Ngắt phiên AI</span>
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {backendOnline ? (
            <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <span className="text-[var(--text-secondary)] truncate">
            {backendOnline === false
              ? 'Tommy AI Backend chưa phản hồi (127.0.0.1:18010)'
              : 'Chưa xác thực phiên dữ liệu Tommy AI'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {backendOnline === false && (
            <button
              type="button"
              onClick={() => void checkHealth()}
              className="rounded-lg border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-raised)]"
            >
              Thử lại
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpenForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg [background:var(--cta-bg)] hover:[background:var(--cta-hover-bg)] text-[var(--cta-fg)] px-2.5 py-1 text-[11px] font-semibold transition-opacity"
          >
            <KeyRound className="h-3 w-3" />
            <span>{openForm ? 'Đóng' : 'Kết nối phiên AI'}</span>
          </button>
        </div>
      </div>

      {openForm && (
        <form onSubmit={handleConnect} className="mt-3 space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
          <div className={compact ? 'space-y-2' : 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'}>
            <Input
              label="Email RoadGuard"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="pm@hoanghai.vn"
              autoComplete="username"
              required
            />
            <Input
              label="Mật khẩu"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu RoadGuard"
              autoComplete="current-password"
              required
            />
          </div>
          {authError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {authError}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              Xác thực trực tiếp qua RoadGuard BE (chỉ PM/Giám sát).
            </span>
            <button
              type="submit"
              disabled={authLoading || !email.trim() || !password}
              className="rounded-lg [background:var(--cta-bg)] hover:[background:var(--cta-hover-bg)] text-[var(--cta-fg)] px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              {authLoading ? 'Đang xác thực…' : 'Đăng nhập Tommy'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
