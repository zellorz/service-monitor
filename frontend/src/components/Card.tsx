import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
}

export default function Card({ children }: Props) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">{children}</div>
  )
}
