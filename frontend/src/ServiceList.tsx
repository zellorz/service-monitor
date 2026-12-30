import { useEffect, useState } from 'react'
import ServiceForm from './ServiceForm'
import { deleteService, getServices, type Service } from './api'
import Card from './components/Card'
import StatusBadge from './components/StatusBadge'
import Button from './components/Button'
import ServiceHistory from './ServiceHistory'

const REFRESH_MS = 30_000 // refresh every 30 seconds


// Show addresses without the protocol or a trailing slash: the stored URL stays complete
function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

type Props = {
  token: string
  isAdmin: boolean
  readOnly: boolean
}

export default function ServiceList({ token, isAdmin, readOnly }: Props) {
  const [services, setServices] = useState<Service[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)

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
    if (!window.confirm(`Delete "${service.name}"? Its check history will be deleted too.`)) return
    try {
      await deleteService(token, service.id)
      setServices((current) => (current ?? []).filter((item) => item.id !== service.id))
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Something went wrong')
    }
  }

  function handleCreated(created: Service) {
    setServices((current) => [...(current ?? []), created])
    setAdding(false)
  }

  function handleUpdated(updated: Service) {
    setServices((current) =>
      (current ?? []).map((item) => (item.id === updated.id ? updated : item)),
    )
    setEditingId(null)
  }

  if (error) return <p className="text-red-400">{error}</p>
  if (services === null) return <p className="text-slate-400">Loading your sites…</p>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{isAdmin ? 'All sites' : 'Your sites'}</h2>
          {!readOnly && !adding && services.length > 0 && (
          <Button onClick={() => setAdding(true)}>+ Add site</Button>
        )}
      </div>

      {adding && (
        <ServiceForm
          token={token}
          canEditInterval={isAdmin}
          onSaved={handleCreated}
          onCancel={() => setAdding(false)}
        />
      )}

      {services.length === 0 && !adding && (
        <Card>
          <h3 className="font-semibold">No sites yet</h3>
          <p className="mt-1 text-sm text-slate-400">
            Add a website and we'll start checking it within a minute. Open its history to see
            response times and any downtime.
          </p>
          {!readOnly && (
            <div className="mt-4">
              <Button onClick={() => setAdding(true)}>Add your first site</Button>
            </div>
          )}
        </Card>
      )}
      {services.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {services.map((service) => (
            <li key={service.id}>
              {editingId === service.id ? (
                <ServiceForm
                  token={token}
                  service={service}
                  canEditInterval={isAdmin}
                  onSaved={handleUpdated}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <Card>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold">{service.name}</h3>
                    <StatusBadge check={service.last_check} />
                  </div>
                  <a
                    href={service.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 block truncate text-sm text-slate-400 hover:text-slate-200 hover:underline"
                  >
                    {displayUrl(service.url)}
                  </a>
                  {isAdmin && (
                    <p className="mt-1 text-xs text-slate-500">Owner: {service.owner_email}</p>
                  )}
                  <p className="mt-3 text-xs text-slate-500">
                    {service.last_check
                      ? `${service.last_check.response_time_ms ?? '—'} ms · checked at ${new Date(
                          service.last_check.checked_at,
                        ).toLocaleTimeString()}`
                      : 'Waiting for the first check…'}
                    {` · every ${service.interval_minutes} min`}
                    {service.is_active ? '' : ' · paused'}
                  </p>
                                    {service.last_check && !service.last_check.is_up && (
                    <p className="mt-1 text-xs text-red-400">
                      {service.last_check.status_code
                        ? `HTTP ${service.last_check.status_code}`
                        : service.last_check.error}
                    </p>
                  )}
                  <div className="mt-4 flex gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => setOpenId(openId === service.id ? null : service.id)}
                    >
                      {openId === service.id ? 'Hide history' : 'History'}
                    </Button>
                    {!readOnly && (
                      <>
                        <Button variant="secondary" onClick={() => setEditingId(service.id)}>
                          Edit
                        </Button>
                        <Button variant="danger" onClick={() => void handleDelete(service)}>
                          Delete
                        </Button>
                      </>
                    )}
                  </div>                  {openId === service.id && (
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
