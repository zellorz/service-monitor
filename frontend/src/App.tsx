import { useEffect, useState } from 'react'
import LoginForm from './LoginForm'
import ServiceList from './ServiceList'
import UserList from './UserList'
import { demoLogin, getMe, getStoredToken, storeToken, type User } from './api'

type View = 'services' | 'users'
type AuthMode = 'login' | 'register'

export default function App() {
  const [token, setToken] = useState<string | null>(getStoredToken)
  const [user, setUser] = useState<User | null>(null)
  const [view, setView] = useState<View>('services')
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [demoLoading, setDemoLoading] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    getMe(token)
      .then(setUser)
      .catch(() => {
        storeToken(null)
        setToken(null)
      })
  }, [token])

  function handleLogin(newToken: string) {
    storeToken(newToken)
    setToken(newToken)
  }

  // nextMode: which tab the login screen opens on (Register when leaving the demo to sign up)
  function handleLogout(nextMode: AuthMode = 'login') {
    storeToken(null)
    setToken(null)
    setUser(null)
    setView('services')
    setAuthMode(nextMode)
  }

  async function handleDemo() {
    setDemoError(null)
    setDemoLoading(true)
    try {
      handleLogin(await demoLogin())
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setDemoLoading(false)
    }
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-start justify-center bg-slate-950 p-6 pt-[max(1.5rem,calc(50vh-290px))] text-slate-100">
        <div className="w-full max-w-sm space-y-6">
          <div className="text-center">
            <p className="text-lg font-semibold tracking-tight">Service Monitor</p>
            <p className="mt-1 text-sm text-slate-400">
              Keeps an eye on your websites. It checks them every few minutes and shows you when
              one goes down.
            </p>
          </div>
          <LoginForm onLogin={handleLogin} initialMode={authMode} />
          <div className="text-center text-sm text-slate-400">
            Just looking?{' '}
            <button
              type="button"
              onClick={() => void handleDemo()}
              disabled={demoLoading}
              className="font-medium text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
            >
              {demoLoading ? 'Opening the demo…' : 'Try the demo'}
            </button>
            {demoError && <p className="mt-2 text-red-400">{demoError}</p>}
          </div>
        </div>
      </main>
    )
  }

  const isAdmin = user?.role === 'admin'
  const isDemo = user?.is_demo === true

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Service Monitor</h1>
            <p className="text-sm text-slate-400">
              {!user ? '…' : isDemo ? 'Demo account' : `${user.email} · ${user.role}`}
            </p>
          </div>
          <button
            onClick={() => handleLogout()}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm transition hover:bg-slate-800"
          >
            {isDemo ? 'Exit demo' : 'Log out'}
          </button>
        </header>

        {isDemo && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm">
            <p>You're viewing a read-only demo. Register to monitor your own sites.</p>
            <button
              onClick={() => handleLogout('register')}
              className="rounded-lg bg-sky-500 px-3 py-1.5 font-medium text-slate-950 transition hover:bg-sky-400"
            >
              Register
            </button>
          </div>
        )}

        {isAdmin && (
          <nav className="flex gap-2 border-b border-slate-800">
            {(['services', 'users'] as const).map((item) => (
              <button
                key={item}
                onClick={() => setView(item)}
                className={`-mb-px border-b-2 px-4 py-2 text-sm capitalize transition ${
                  view === item
                    ? 'border-emerald-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {item}
              </button>
            ))}
          </nav>
        )}

        {isAdmin && view === 'users' && user ? (
          <UserList token={token} currentUserId={user.id} />
        ) : (
          <ServiceList token={token} isAdmin={isAdmin} readOnly={isDemo} />
        )}
      </div>
    </main>
  )
}
