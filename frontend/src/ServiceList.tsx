import { useEffect, useState } from 'react'
import AddServiceForm from './AddServiceForm'
import { getServices, type Service } from './api'
import Card from './components/Card'
import StatusBadge from './components/StatusBadge'

const REFRESH_MS = 30_000 // refresh every 30 seconds

type Props = {
  token: string
  isAdmin: boolean
}

export default function ServiceList({ token, isAdmin }: Props) {
  const [services, setServices] = useState<Service[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    function load() {
      getServices(token)
        .then((data) => {
          setServices(data)
          setError(null)
        })
        .catch((err: Error) => setError(err.message))
    }

    load() // first load, right away
    const timer = setInterval(load, REFRESH_MS) // then every 30 s
    return () => clearInterval(timer) // stop when the component disappears
  }, [token])

  if (error) return <p className="text-red-400">{error}</p>
  if (services === null) return <p className="text-slate-400">Loading services…</p>

  return (
    <div className="space-y-4">
      {isAdmin && (
        <AddServiceForm
          token={token}
          onCreated={(service) => setServices((current) => [...(current ?? []), service])}
        />
      )}

      {services.length === 0 ? (
        <p className="text-slate-400">No services yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {services.map((service) => (
            <li key={service.id}>
              <Card>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{service.name}</h2>
                  <StatusBadge check={service.last_check} />
                </div>
                <p className="mt-1 truncate text-sm text-slate-400">{service.url}</p>
                <p className="mt-3 text-xs text-slate-500">
                  {service.last_check
                    ? `${service.last_check.response_time_ms ?? '—'} ms · checked at ${new Date(
                        service.last_check.checked_at,
                      ).toLocaleTimeString()}`
                    : 'Not checked yet'}
                  {` · every ${service.interval_minutes} min`}
                  {service.is_active ? '' : ' · paused'}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
