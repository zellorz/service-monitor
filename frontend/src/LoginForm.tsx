import { useState } from 'react'
import { login, register } from './api'

type Props = {
  onLogin: (token: string) => void
}

type Mode = 'login' | 'register'

export default function LoginForm({ onLogin }: Props) {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const isRegister = mode === 'register'

  async function handleSubmit() {
    setError(null)
    setLoading(true)
    try {
      if (isRegister) {
        await register(email, password)
      }
      // After signing up, log in straight away so the user lands on the dashboard
      const token = await login(email, password)
      onLogin(token)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  function toggleMode() {
    setMode(isRegister ? 'login' : 'register')
    setEmail('')
    setPassword('')
    setError(null)
  }

  return (
    <form
      key={mode}
      onSubmit={(event) => {
        event.preventDefault() // stop the browser from reloading the page
        void handleSubmit()
      }}
      className="animate-flip-in motion-reduce:animate-none w-full max-w-sm space-y-5 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 shadow-xl"
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Service Monitor</h1>
        <p className="mt-1 text-sm text-slate-400">
          {isRegister ? 'Create an account to monitor your sites' : 'Sign in to see your services'}
        </p>
      </div>

      <label className="block">
        <span className="text-sm text-slate-300">Email</span>
        <input
          type="email"
          required
          value={email}
          autoComplete="email"
          onChange={(event) => setEmail(event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-emerald-500"
        />
      </label>

      <label className="block">
        <span className="text-sm text-slate-300">Password</span>
        <input
          type="password"
          required
          // Only a hint for the user: the real rule is enforced by the API
          minLength={isRegister ? 8 : undefined}
          maxLength={128}
          value={password}
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-emerald-500"
        />
        {isRegister && (
          <span className="mt-1 block text-xs text-slate-500">At least 8 characters</span>
        )}
      </label>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-emerald-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
      >
        {loading
          ? isRegister
            ? 'Creating account…'
            : 'Signing in…'
          : isRegister
            ? 'Create account'
            : 'Sign in'}
      </button>

      <p className="text-center text-sm text-slate-400">
        {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
        <button
          type="button"
          onClick={toggleMode}
          className="font-medium text-emerald-400 hover:text-emerald-300"
        >
          {isRegister ? 'Sign in' : 'Sign up'}
        </button>
      </p>
    </form>
  )
}
