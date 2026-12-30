import { useLayoutEffect, useRef, useState } from 'react'
import { login, register } from './api'

type Props = {
  onLogin: (token: string) => void
  initialMode?: Mode
}

type Mode = 'login' | 'register'

// Full class names: Tailwind only generates classes it can find written out in the code
const ACCENT = {
  login: {
    tab: 'border-emerald-500 text-emerald-300',
    focus: 'focus:border-emerald-500',
    button: 'bg-emerald-500 hover:bg-emerald-400',
  },
  register: {
    tab: 'border-sky-500 text-sky-300',
    focus: 'focus:border-sky-500',
    button: 'bg-sky-500 hover:bg-sky-400',
  },
} as const

const TABS: { mode: Mode; label: string }[] = [
  { mode: 'login', label: 'Log in' },
  { mode: 'register', label: 'Register' },
]

export default function LoginForm({ onLogin, initialMode = 'login' }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Measure the form and give the box an explicit height, so the change can be animated
  const contentRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number>()

  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content) return
    const observer = new ResizeObserver(() => setHeight(content.offsetHeight))
    observer.observe(content)
    return () => observer.disconnect() // stop observing when the component disappears
  }, [])

  const isRegister = mode === 'register'
  const accent = ACCENT[mode]
  const inputClass = `mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none ${accent.focus}`

  function switchMode(next: Mode) {
    if (next === mode) return
    setMode(next)
    setEmail('')
    setPassword('')
    setConfirmPassword('')
    setShowPassword(false)
    setError(null)
  }

  async function handleSubmit() {
    setError(null)
    if (isRegister && password !== confirmPassword) {
      setError("Passwords don't match")
      return
    }
    setLoading(true)
    try {
      if (isRegister) {
        await register(email, password)
      }
      // After registering, log in straight away so the user lands on the dashboard
      const token = await login(email, password)
      onLogin(token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-sm transform-gpu overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl">
      <div role="tablist" className="grid grid-cols-2 border-b border-slate-800">
        {TABS.map((tab) => (
          <button
            key={tab.mode}
            type="button"
            role="tab"
            aria-selected={mode === tab.mode}
            onClick={() => switchMode(tab.mode)}
            className={`-mb-px border-b-2 py-3 text-sm font-medium transition ${
              mode === tab.mode
                ? ACCENT[tab.mode].tab
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        style={{ height }}
        className="overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none"
      >
        <div ref={contentRef}>
          <form
            id="auth-form"
            onSubmit={(event) => {
              event.preventDefault() // stop the browser from reloading the page
              void handleSubmit()
            }}
            className="space-y-5 px-8 pt-8"
          >
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">
                {isRegister ? 'Create your account' : 'Welcome back'}
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                {isRegister ? 'Free, and it only takes a minute' : 'Log in to check on your sites'}
              </p>
            </div>

            <label className="block">
              <span className="text-sm text-slate-300">Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={inputClass}
              />
            </label>

            <PasswordField
              label="Password"
              value={password}
              onChange={setPassword}
              visible={showPassword}
              onToggleVisible={() => setShowPassword((current) => !current)}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={isRegister ? 8 : undefined}
              inputClass={inputClass}
              hint={isRegister ? 'At least 8 characters' : undefined}
            />

            {isRegister && (
              <div className="animate-fade-in motion-reduce:animate-none">
                <PasswordField
                  label="Confirm password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  visible={showPassword}
                  onToggleVisible={() => setShowPassword((current) => !current)}
                  autoComplete="new-password"
                  inputClass={inputClass}
                />
              </div>
            )}

            {error && <p className="text-sm text-red-400">{error}</p>}
          </form>
        </div>
      </div>

      {/* Outside the animated area, so it follows the bottom edge as the box resizes */}
      <div className="px-8 pt-5 pb-8">
        <button
          type="submit"
          form="auth-form"
          disabled={loading}
          className={`w-full rounded-lg px-4 py-2 font-medium text-slate-950 transition duration-300 disabled:opacity-50 ${accent.button}`}
        >
          {loading
            ? isRegister
              ? 'Creating account…'
              : 'Logging in…'
            : isRegister
              ? 'Create account'
              : 'Log in'}
        </button>
      </div>
    </div>
  )
}

type PasswordFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  visible: boolean
  onToggleVisible: () => void
  autoComplete: string
  inputClass: string
  minLength?: number
  hint?: string
}

function PasswordField({
  label,
  value,
  onChange,
  visible,
  onToggleVisible,
  autoComplete,
  inputClass,
  minLength,
  hint,
}: PasswordFieldProps) {
  return (
    <label className="block">
      <span className="text-sm text-slate-300">{label}</span>
      <div className="relative">
        <input
          type={visible ? 'text' : 'password'}
          required
          // Only a hint for the user: the real rule is enforced by the API
          minLength={minLength}
          maxLength={128}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${inputClass} pr-10`}
        />
        <button
          type="button"
          onClick={onToggleVisible}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 mt-1 flex items-center px-3 text-slate-400 hover:text-slate-200"
        >
          <EyeIcon crossed={visible} />
        </button>
      </div>
      {hint && (
        <span className="mt-1 block animate-fade-in text-xs text-slate-500 motion-reduce:animate-none">
          {hint}
        </span>
      )}
    </label>
  )
}

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="M3 3l18 18" />}
    </svg>
  )
}
