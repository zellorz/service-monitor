import { useEffect, useState } from 'react'
import ServiceForm from './ServiceForm'
import { deleteService, getServices, type Service } from './api'
import Card from './components/Card'
import StatusBadge from './components/StatusBadge'
import Button from './components/Button'
import ServiceHistory from './ServiceHistory'

const REFRESH_MS = 30_000 // refresh every 30 seconds

type Props = {
  token: string
  isAdmin: boolean
}

export default function ServiceList({ token, isAdmin }: Props) {
  const [services, setServices] = useState<Service[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)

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

  async function handleDelete(service: Service) {
    if (!window.confirm(`Delete "${service.name}" and all its check history?`)) return
    try {
      await deleteService(token, service.id)
      setServices((current) => (current ?? []).filter((item) => item.id !== service.id))
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Something went wrong')
    }
  }

  function handleUpdated(updated: Service) {
    setServices((current) =>
      (current ?? []).map((item) => (item.id === updated.id ? updated : item)),
    )
    setEditingId(null)
  }

  if (error) return <p className="text-red-400">{error}</p>
  if (services === null) return <p className="text-slate-400">Loading services…</p>

  return (
    <div className="space-y-4">
      <ServiceForm
        token={token}
        minInterval={isAdmin ? 1 : 5}
        onSaved={(service) => setServices((current) => [...(current ?? []), service])}
      />

      {services.length === 0 ? (
        <p className="text-slate-400">No services yet. Add your first one above.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {services.map((service) => (
            <li key={service.id}>
              {editingId === service.id ? (
                <ServiceForm
                  token={token}
                  service={service}
                  minInterval={isAdmin ? 1 : 5}
                  onSaved={handleUpdated}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <Card>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-semibold">{service.name}</h2>
                    <StatusBadge check={service.last_check} />
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-400">{service.url}</p>
                  {isAdmin && (
                    <p className="mt-1 text-xs text-slate-500">Owner: {service.owner_email}</p>
                  )}
                  <p className="mt-3 text-xs text-slate-500">
                    {service.last_check
                      ? `${service.last_check.response_time_ms ?? '—'} ms · checked at ${new Date(
                          service.last_check.checked_at,
                        ).toLocaleTimeString()}`
                      : 'Not checked yet'}
                    {` · every ${service.interval_minutes} min`}
                    {service.is_active ? '' : ' · paused'}
                  </p>
                  <div className="mt-4 flex gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => setOpenId(openId === service.id ? null : service.id)}
                    >
                      {openId === service.id ? 'Hide history' : 'History'}
                    </Button>
                    <Button variant="secondary" onClick={() => setEditingId(service.id)}>
                      Edit
                    </Button>
                    <Button variant="danger" onClick={() => void handleDelete(service)}>
                      Delete
                    </Button>
                  </div>
                  {openId === service.id && (
                    <ServiceHistory token={token} serviceId={service.id} />
                  )}
                </Card>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
