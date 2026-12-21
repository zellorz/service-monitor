import { useState, type ReactNode } from 'react'
import { createService, updateService, type Service, type ServiceInput } from './api'
import Button from './components/Button'
import Card from './components/Card'

type Props = {
  token: string
  service?: Service // when given, the form edits it; otherwise it creates a new one
  onSaved: (service: Service) => void
  onCancel?: () => void
  canEditInterval?: boolean // only admins choose how often a site is checked
}

const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-500'

export default function ServiceForm({
  token,
  service,
  onSaved,
  onCancel,
  canEditInterval = false,
}: Props) {
  const isEdit = service !== undefined

  // Start with the service's values when editing, empty when creating
  const [name, setName] = useState(service?.name ?? '')
  const [url, setUrl] = useState(service?.url ?? '')
  const [intervalMinutes, setIntervalMinutes] = useState(service?.interval_minutes ?? 5)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit() {
    setError(null)
    setSaving(true)
    // When creating, the API names the site after its domain.
    // Regular users never send an interval: the API uses its default (5 minutes).
    const data: ServiceInput = { url }
    if (isEdit) data.name = name
    if (canEditInterval) data.interval_minutes = intervalMinutes
    try {
      if (isEdit) {
        const updated = await updateService(token, service.id, data)
        onSaved({ ...service, ...updated }) // keep the last check we already had
      } else {
        onSaved(await createService(token, data))
        setUrl('')
        setIntervalMinutes(5)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void handleSubmit()
        }}
        className="space-y-4"
      >
        <h2 className="font-semibold">{isEdit ? 'Edit site' : 'Add a site'}</h2>

        {isEdit && (
          <Field label="Display name" hint="How this site appears in your list.">
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          </Field>
        )}

        <Field
          label="Website address"
          hint={!isEdit && !canEditInterval ? "We'll check it every 5 minutes." : undefined}
        >
          <input
            required
            type="text"
            inputMode="url"
            placeholder="e.g. mysite.com"
            autoFocus={!isEdit}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className={inputClass}
          />
        </Field>

        {canEditInterval && (
          <Field label="Check every (minutes)">
            <input
              required
              type="number"
              min={1}
              max={1440}
              value={intervalMinutes}
              onChange={(event) => setIntervalMinutes(Number(event.target.value))}
              className={`${inputClass} w-24`}
            />
          </Field>
        )}

        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save' : 'Add site'}
          </Button>
          {onCancel && (
            <Button type="button" variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm text-slate-300">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}
