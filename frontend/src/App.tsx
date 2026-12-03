import { useEffect, useState } from 'react'
import LoginForm from './LoginForm'
import { getMe, getStoredToken, storeToken, type User } from './api'

export default function App() {
  const [token, setToken] = useState<string | null>(getStoredToken)
  const [user, setUser] = useState<User | null>(null)

  // Whenever the token changes, ask the API who we are
  useEffect(() => {
    if (!token) return
    getMe(token)
      .then(setUser)
      .catch(() => {
        // Invalid or expired token: forget it and show the login again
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

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
      {token ? (
        <div className="text-center">
          <p className="text-slate-400">Signed in as</p>
          <p className="text-xl font-semibold">{user?.email ?? '…'}</p>
          <p className="text-sm text-slate-500">{user?.role}</p>
          <button
            onClick={handleLogout}
            className="mt-4 rounded-lg border border-slate-700 px-4 py-2 text-sm transition hover:bg-slate-800"
          >
            Sign out
          </button>
        </div>
      ) : (
        <LoginForm onLogin={handleLogin} />
      )}
    </main>
  )
}
