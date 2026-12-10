import { useState } from 'react'
import { createService, type Service } from './api'
import Button from './components/Button'
import Card from './components/Card'

type Props = {
  token: string
  onCreated: (service: Service) => void
}

const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-500'

export default function AddServiceForm({ token, onCreated }: Props) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [intervalMinutes, setIntervalMinutes] = useState(5)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit() {
    setError(null)
    setSaving(true)
    try {
      const service = await createService(token, {
        name,
        url,
        interval_minutes: intervalMinutes,
      })
      onCreated(service)
      setName('')
      setUrl('')
      setIntervalMinutes(5)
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
        <h2 className="font-semibold">Add a service</h2>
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
            type="url"
            placeholder="https://example.com"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className={inputClass}
          />
          <input
            required
            type="number"
            min={1}
            max={1440}
            title="Check interval in minutes"
            value={intervalMinutes}
            onChange={(event) => setIntervalMinutes(Number(event.target.value))}
            className={`${inputClass} sm:w-24`}
          />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <Button type="submit" disabled={saving}>
          {saving ? 'Adding…' : 'Add service'}
        </Button>
      </form>
    </Card>
  )
}
