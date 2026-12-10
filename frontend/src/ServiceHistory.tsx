import { useEffect, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getChecks, type Check } from './api'

type Props = {
  token: string
  serviceId: number
}

export default function ServiceHistory({ token, serviceId }: Props) {
  const [checks, setChecks] = useState<Check[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getChecks(token, serviceId)
      .then(setChecks)
      .catch((err: Error) => setError(err.message))
  }, [token, serviceId])

  if (error) return <p className="mt-4 text-sm text-red-400">{error}</p>
  if (checks === null) return <p className="mt-4 text-sm text-slate-400">Loading history…</p>
  if (checks.length === 0) return <p className="mt-4 text-sm text-slate-400">No checks yet.</p>

  const upCount = checks.filter((check) => check.is_up).length
  const uptime = Math.round((upCount / checks.length) * 100)

  // The API returns newest first; a time chart reads old (left) to new (right)
  const data = [...checks].reverse().map((check) => ({
    time: new Date(check.checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    ms: check.response_time_ms,
  }))

  return (
    <div className="mt-4 space-y-2">
      <p className="text-xs text-slate-400">
        Uptime {uptime}% over the last {checks.length} checks
      </p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid stroke="#1e293b" vertical={false} />
            <XAxis dataKey="time" stroke="#64748b" fontSize={11} tickLine={false} />
            <YAxis stroke="#64748b" fontSize={11} tickLine={false} unit=" ms" width={60} />
            <Tooltip
              contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8 }}
            />
            <Line type="monotone" dataKey="ms" stroke="#34d399" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
