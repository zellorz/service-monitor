import { useEffect, useState } from 'react'
import LoginForm from './LoginForm'
import ServiceList from './ServiceList'
import { getMe, getStoredToken, storeToken, type User } from './api'

export default function App() {
  const [token, setToken] = useState<string | null>(getStoredToken)
  const [user, setUser] = useState<User | null>(null)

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
  }

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
        <LoginForm onLogin={handleLogin} />
      </main>
    )
  }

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

        <ServiceList token={token} isAdmin={user?.role === 'admin'} />
      </div>
    </main>
  )
}
