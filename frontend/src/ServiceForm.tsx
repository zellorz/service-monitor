import { useState } from 'react'
import { createService, updateService, type Service } from './api'
import Button from './components/Button'
import Card from './components/Card'

type Props = {
  token: string
  service?: Service // when given, the form edits it; otherwise it creates a new one
  onSaved: (service: Service) => void
  onCancel?: () => void
  minInterval?: number // lowest interval the user may choose

}

const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-500'

export default function ServiceForm({ token, service, onSaved, onCancel, minInterval = 1 }: Props) {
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
    const data = { name, url, interval_minutes: intervalMinutes }
    try {
      if (isEdit) {
        const updated = await updateService(token, service.id, data)
        onSaved({ ...service, ...updated }) // keep the last check we already had
      } else {
        onSaved(await createService(token, data))
        setName('')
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
        className="space-y-3"
      >
        <h2 className="font-semibold">{isEdit ? 'Edit service' : 'Add a service'}</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
          <input
            required
            placeholder="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
          />
          <input
            required
            type="text"
            inputMode="url"
            placeholder="example.com"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className={inputClass}
          />
          <input
            required
            type="number"
            min={minInterval}
            max={1440}
            title="Check interval in minutes"
            value={intervalMinutes}
            onChange={(event) => setIntervalMinutes(Number(event.target.value))}
            className={`${inputClass} sm:w-24`}
          />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save' : 'Add service'}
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
