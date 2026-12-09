import type { Check } from '../api'

type Props = {
  check: Check | null
}

export default function StatusBadge({ check }: Props) {
  if (!check) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
        <span className="size-2 rounded-full bg-slate-500" />
        Pending
      </span>
    )
  }

  const color = check.is_up ? 'text-emerald-400' : 'text-red-400'
  const dot = check.is_up ? 'bg-emerald-400' : 'bg-red-400'

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${color}`}>
      <span className={`size-2 rounded-full ${dot}`} />
      {check.is_up ? 'Up' : 'Down'}
    </span>
  )
}
