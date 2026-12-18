import { useEffect, useState } from 'react'
import LoginForm from './LoginForm'
import ServiceList from './ServiceList'
import UserList from './UserList'
import { getMe, getStoredToken, storeToken, type User } from './api'

type View = 'services' | 'users'

export default function App() {
  const [token, setToken] = useState<string | null>(getStoredToken)
  const [user, setUser] = useState<User | null>(null)
  const [view, setView] = useState<View>('services')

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

  function handleLogout() {
    storeToken(null)
    setToken(null)
    setUser(null)
    setView('services')
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-start justify-center bg-slate-950 p-6 pt-[max(1.5rem,calc(50vh_-_250px))] text-slate-100">        <LoginForm onLogin={handleLogin} />
      </main>
    )
  }

  const isAdmin = user?.role === 'admin'

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Service Monitor</h1>
            <p className="text-sm text-slate-400">{user ? `${user.email} · ${user.role}` : '…'}</p>
          </div>
          <button
            onClick={handleLogout}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm transition hover:bg-slate-800"
          >
            Sign out
          </button>
        </header>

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
          <ServiceList token={token} isAdmin={isAdmin} />
        )}
      </div>
    </main>
  )
}
