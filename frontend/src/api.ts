export type User = {
  id: number
  email: string
  role: 'user' | 'admin'
  created_at: string
}

const TOKEN_KEY = 'service-monitor-token'

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function storeToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export async function login(email: string, password: string): Promise<string> {
  // The API expects a form (OAuth2), not JSON, with the email as "username"
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    body: new URLSearchParams({ username: email, password }),
  })
  if (!response.ok) {
    throw new Error('Incorrect email or password')
  }
  const data: { access_token: string } = await response.json()
  return data.access_token
}

export async function getMe(token: string): Promise<User> {
  const response = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error('Session expired')
  }
  return response.json()
}

export type Check = {
  id: number
  checked_at: string
  is_up: boolean
  status_code: number | null
  response_time_ms: number | null
  error: string | null
}

export type Service = {
  id: number
  name: string
  url: string
  interval_minutes: number
  is_active: boolean
  created_at: string
  last_check: Check | null
}

export async function getServices(token: string): Promise<Service[]> {
  const response = await fetch('/api/services', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error('Could not load services')
  }
  return response.json()
}
