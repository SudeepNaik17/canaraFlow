import React from 'react'

const STATUS_STYLES: Record<string, string> = {
  Submitted: 'bg-slate-100 text-slate-700 border-slate-300',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'In Progress': 'bg-sky-50 text-sky-800 border-sky-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Completed: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  Rejected: 'bg-red-50 text-red-800 border-red-200',
}

export function StatusBadge({ value }: { value: string }) {
  const cls = STATUS_STYLES[value] || 'bg-slate-100 text-slate-700 border-slate-300'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded ${cls}`}>
      {value}
    </span>
  )
}
