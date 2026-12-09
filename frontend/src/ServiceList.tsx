import { useEffect, useState } from 'react'
import { getServices, type Service } from './api'
import Card from './components/Card'

type Props = {
  token: string
}

export default function ServiceList({ token }: Props) {
  const [services, setServices] = useState<Service[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getServices(token)
      .then(setServices)
      .catch((err: Error) => setError(err.message))
  }, [token])

  if (error) return <p className="text-red-400">{error}</p>
  if (services === null) return <p className="text-slate-400">Loading services…</p>
  if (services.length === 0) return <p className="text-slate-400">No services yet.</p>

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {services.map((service) => (
        <li key={service.id}>
          <Card>
            <h2 className="font-semibold">{service.name}</h2>
            <p className="mt-1 truncate text-sm text-slate-400">{service.url}</p>
            <p className="mt-3 text-xs text-slate-500">
              Every {service.interval_minutes} min · {service.is_active ? 'Active' : 'Paused'}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  )
}
