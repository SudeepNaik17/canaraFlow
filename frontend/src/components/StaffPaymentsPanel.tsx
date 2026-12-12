import React, { useCallback, useEffect, useState } from 'react'
import { CreditCard, Download } from 'lucide-react'
import { apiRequest, downloadProtectedFile } from '../services/api'
import { StatusBadge } from './StatusBadge'
import type { StudentFeeItem } from './StudentPaymentsPanel'

interface StaffPaymentsPanelProps {
  role: 'faculty' | 'hod' | 'admin'
}

export function StaffPaymentsPanel({ role }: StaffPaymentsPanelProps) {
  const [rows, setRows] = useState<StudentFeeItem[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Paid' | 'Pending'>('ALL')
  const [deptFilter, setDeptFilter] = useState('')

  const loadPayments = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter !== 'ALL') params.set('status_filter', statusFilter)
      if (role === 'admin' && deptFilter) params.set('department_code', deptFilter)
      const endpoint =
        role === 'faculty'
          ? '/api/payments/mentor'
          : role === 'hod'
            ? '/api/payments/hod'
            : '/api/payments/admin'
      const qs = params.toString()
      const res = await apiRequest<StudentFeeItem[]>(qs ? `${endpoint}?${qs}` : endpoint)
      setRows(res)
    } finally {
      setLoading(false)
    }
  }, [role, statusFilter, deptFilter])

  useEffect(() => {
    loadPayments()
  }, [loadPayments])

  const paidRows = rows.filter((r) => r.status === 'Paid')
  const pendingRows = rows.filter((r) => r.status === 'Pending')
  const totalCollected = rows.reduce((s, r) => s + (r.paid_amount_inr || 0), 0)

  const headingTitle =
    role === 'faculty'
      ? 'Mentee College & Hostel Fee Payments'
      : role === 'hod'
        ? 'Department Student Fee & Hostel Payments'
        : 'All-Department Student Fee & Hostel Payments'

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total Fee Records</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">{rows.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Paid</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700">{paidRows.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Pending</div>
          <div className="mt-1.5 text-2xl font-semibold text-amber-700">{pendingRows.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total Collected</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">
            ₹{totalCollected.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <CreditCard className="w-4 h-4 text-blue-900" />
          <span>{headingTitle}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {role === 'admin' && (
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="">All Departments</option>
              <option value="CSE">CSE</option>
              <option value="AIML">AIML</option>
              <option value="IS">IS</option>
              <option value="EC">EC</option>
            </select>
          )}
          {(['ALL', 'Paid', 'Pending'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded border text-xs cursor-pointer ${
                statusFilter === st
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Student</th>
                <th className="px-4 py-2.5 font-medium">USN</th>
                <th className="px-4 py-2.5 font-medium">Dept / Sem</th>
                {role !== 'faculty' && <th className="px-4 py-2.5 font-medium">Mentor</th>}
                <th className="px-4 py-2.5 font-medium">Fee Type</th>
                <th className="px-4 py-2.5 font-medium">Amount</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Receipt / UTR</th>
                <th className="px-4 py-2.5 font-medium">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                    Loading fee payment records...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                    No student payment records found for this scope.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.student_name}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{r.student_usn}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {r.department_code} · Sem {r.semester || '-'}
                    </td>
                    {role !== 'faculty' && (
                      <td className="px-4 py-2.5 text-slate-600">{r.mentor_name || 'Unassigned'}</td>
                    )}
                    <td className="px-4 py-2.5 text-slate-800">
                      {r.fee_type === 'hostel_fee' ? 'Hostel Fee' : 'College Fee'}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      <div>₹{(r.paid_amount_inr || 0).toLocaleString('en-IN')} / ₹{r.amount_inr.toLocaleString('en-IN')}</div>
                      {r.remaining_amount_inr > 0 && (r.paid_amount_inr || 0) > 0 && (
                        <div className="text-[10px] text-amber-700 font-normal">
                          Rem: ₹{r.remaining_amount_inr.toLocaleString('en-IN')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge value={r.status === 'Paid' ? 'Completed' : (r.paid_amount_inr || 0) > 0 ? 'In Progress' : 'Pending'} />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                      {(r.paid_amount_inr || 0) > 0 ? (
                        <div>
                          <div className="font-semibold text-slate-800">{r.receipt_number || '-'}</div>
                          {r.utr_number && <div className="text-slate-500">UTR: {r.utr_number}</div>}
                          {r.razorpay_payment_id && (
                            <div className="text-slate-400">{r.razorpay_payment_id}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">Awaiting Payment</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {(r.paid_amount_inr || 0) > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            downloadProtectedFile(
                              `/api/payments/${r.id}/receipt`,
                              `Receipt_${r.receipt_number || r.id}.pdf`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
