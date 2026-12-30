export type User = {
  id: number
  email: string
  role: 'user' | 'admin'
  created_at: string
  is_demo: boolean
}

export type AdminUserRow = User & {
  service_count: number
}

const TOKEN_KEY = 'service-monitor-token'

// FastAPI sends errors as { detail: "..." }, or as a list for validation errors
async function errorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json()
    if (typeof body.detail === 'string') return body.detail
    if (Array.isArray(body.detail) && body.detail[0]?.msg) return body.detail[0].msg
  } catch {
    // the response had no JSON body
  }
  return fallback
}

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

export async function demoLogin(): Promise<string> {
  const response = await fetch('/api/auth/demo', { method: 'POST' })
  if (!response.ok) {
    throw new Error(await errorMessage(response, 'The demo is not available right now'))
  }
  const data: { access_token: string } = await response.json()
  return data.access_token
}

export async function register(email: string, password: string): Promise<void> {
  // Unlike login, register takes JSON
  const response = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (response.ok) return
  if (response.status === 409) throw new Error('That email is already registered')
  if (response.status === 403) throw new Error('Sign-up is currently closed')
  if (response.status === 422) {
    throw new Error('Use a valid email and a password of 8 to 128 characters')
  }
  throw new Error(`Could not create the account (HTTP ${response.status})`)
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
  owner_email: string
  last_check: Check | null
}

export async function getServices(token: string): Promise<Service[]> {
  const response = await fetch('/api/services', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error('Could not load your sites')
  }
  return response.json()
}

export type ServiceInput = {
  name?: string // optional when creating: the API uses the domain
  url: string
  interval_minutes?: number // only admins choose it; the API defaults to 5}
}

export async function createService(
  token: string,
  data: ServiceInput,
): Promise<Service> {
  const response = await fetch('/api/services', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    throw new Error(await errorMessage(response, 'Could not add the site'))
  }
  return response.json() // the API now returns the service with its first check
}

export async function updateService(
  token: string,
  id: number,
  data: ServiceInput,
): Promise<Service> {
  const response = await fetch(`/api/services/${id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    throw new Error(await errorMessage(response, 'Could not update the site'))
  }
  return response.json()
}

export async function deleteService(token: string, id: number): Promise<void> {
  const response = await fetch(`/api/services/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error('Could not delete the service')
  }
}

export async function getChecks(token: string, serviceId: number, limit = 50): Promise<Check[]> {
  const response = await fetch(`/api/services/${serviceId}/checks?limit=${limit}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error('Could not load the check history')
  }
  return response.json()
}

export async function getUsers(token: string): Promise<AdminUserRow[]> {
  const response = await fetch('/api/users', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error(await errorMessage(response, 'Could not load users'))
  }
  return response.json()
}

export async function deleteUser(token: string, id: number): Promise<void> {
  const response = await fetch(`/api/users/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    throw new Error(await errorMessage(response, 'Could not delete the user'))
  }
}
