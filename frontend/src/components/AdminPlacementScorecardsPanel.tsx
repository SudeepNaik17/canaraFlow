import React, { useEffect, useState } from 'react'
import { Award } from 'lucide-react'
import { apiRequest } from '../services/api'

interface ScorecardRow {
  application_id: number
  student_name: string
  student_usn: string
  department_code: string
  company_name: string
  role_title: string
  status: string
  voice_score?: number | null
  coding_score?: number | null
  integrity_score?: number | null
  total_score?: number | null
  integrity_status?: string | null
  final_verdict?: string | null
  tab_switch_count: number
  paste_violation_count: number
}

export function AdminPlacementScorecardsPanel() {
  const [rows, setRows] = useState<ScorecardRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest<ScorecardRow[]>('/api/placements/admin/scorecards')
      .then(setRows)
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
        <Award className="w-4 h-4 text-blue-900" />
        <h2 className="text-sm font-semibold text-slate-900">
          Placement &amp; AI Internship Qualification Scorecards ({rows.length})
        </h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">Student</th>
              <th className="px-4 py-2.5 font-medium">USN / Dept</th>
              <th className="px-4 py-2.5 font-medium">Company &amp; Role</th>
              <th className="px-4 py-2.5 font-medium">Voice (40%)</th>
              <th className="px-4 py-2.5 font-medium">Coding (40%)</th>
              <th className="px-4 py-2.5 font-medium">Integrity (20%)</th>
              <th className="px-4 py-2.5 font-medium">Total</th>
              <th className="px-4 py-2.5 font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                  Loading placement scorecards...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                  No student AI assessments recorded yet.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.application_id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{r.student_name}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {r.student_usn} · {r.department_code}
                  </td>
                  <td className="px-4 py-2.5 text-slate-800">
                    <div className="font-semibold">{r.company_name}</div>
                    <div className="text-[11px] text-slate-500">{r.role_title}</div>
                  </td>
                  <td className="px-4 py-2.5">{r.voice_score ?? '-'}</td>
                  <td className="px-4 py-2.5">{r.coding_score ?? '-'}</td>
                  <td className="px-4 py-2.5">
                    {r.integrity_score ?? '-'} ({r.integrity_status || '-'})
                  </td>
                  <td className="px-4 py-2.5 font-bold text-slate-900">
                    {r.total_score !== null && r.total_score !== undefined ? `${r.total_score}/100` : '-'}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-slate-800">
                    {r.final_verdict || r.status}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
