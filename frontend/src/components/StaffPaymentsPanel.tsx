import React, { useCallback, useEffect, useState } from 'react'
import { Check, CreditCard, Download, Pencil, PlusCircle, Search, X } from 'lucide-react'
import { apiRequest, downloadProtectedFile } from '../services/api'
import { StatusBadge } from './StatusBadge'
import type { StudentFeeItem } from './StudentPaymentsPanel'

interface StaffPaymentsPanelProps {
  role: 'faculty' | 'hod' | 'admin'
}

interface StudentOption {
  id: number
  full_name: string
  usn: string
  department_code: string
  semester: number | null
}

export function StaffPaymentsPanel({ role }: StaffPaymentsPanelProps) {
  const [rows, setRows] = useState<StudentFeeItem[]>([])
  const [students, setStudents] = useState<StudentOption[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Paid' | 'Pending'>('ALL')
  const [deptFilter, setDeptFilter] = useState('')

  // Admin: set / add fee form
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [studentQuery, setStudentQuery] = useState('')
  const [studentDropdownOpen, setStudentDropdownOpen] = useState(false)
  const [tableSearch, setTableSearch] = useState('')
  const [feeType, setFeeType] = useState<'college_fee' | 'hostel_fee'>('college_fee')
  const [feeAmount, setFeeAmount] = useState('')
  const [academicYear, setAcademicYear] = useState('2026-27')
  const [saving, setSaving] = useState(false)

  // Admin: inline row editing
  const [editingFeeId, setEditingFeeId] = useState<number | null>(null)
  const [editAmount, setEditAmount] = useState('')
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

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

  const loadStudents = useCallback(async () => {
    if (role !== 'admin') return
    try {
      const qs = deptFilter ? `?department_code=${encodeURIComponent(deptFilter)}` : ''
      const res = await apiRequest<StudentOption[]>(`/api/payments/admin/students${qs}`)
      setStudents(res)
    } catch {
      // ignore
    }
  }, [role, deptFilter])

  useEffect(() => {
    loadPayments()
  }, [loadPayments])

  useEffect(() => {
    loadStudents()
  }, [loadStudents])

  const handleSetFee = async (e: React.FormEvent) => {
    e.preventDefault()
    setBanner(null)
    const studentIdNum = Number(selectedStudentId)
    const amtNum = Number(feeAmount)
    if (!studentIdNum) {
      setBanner({ type: 'err', text: 'Please select a student.' })
      return
    }
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setBanner({ type: 'err', text: 'Enter a valid fee amount greater than ₹0.' })
      return
    }
    setSaving(true)
    try {
      const saved = await apiRequest<StudentFeeItem>('/api/payments/admin/set-fee', {
        method: 'POST',
        body: JSON.stringify({
          student_user_id: studentIdNum,
          fee_type: feeType,
          amount_inr: amtNum,
          academic_year: academicYear.trim() || '2026-27',
        }),
      })
      setBanner({
        type: 'ok',
        text: `${saved.fee_type === 'hostel_fee' ? 'Hostel Fee' : 'College Fee'} for ${saved.student_name} (${saved.student_usn}) set to ₹${saved.amount_inr.toLocaleString('en-IN')}.`,
      })
      setFeeAmount('')
      await loadPayments()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save fee.' })
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (row: StudentFeeItem) => {
    setEditingFeeId(row.id)
    setEditAmount(String(row.amount_inr))
    setBanner(null)
  }

  const cancelEdit = () => {
    setEditingFeeId(null)
    setEditAmount('')
  }

  const saveEdit = async (feeId: number) => {
    const amtNum = Number(editAmount)
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setBanner({ type: 'err', text: 'Enter a valid fee amount greater than ₹0.' })
      return
    }
    setSaving(true)
    try {
      const updated = await apiRequest<StudentFeeItem>(`/api/payments/admin/${feeId}`, {
        method: 'PATCH',
        body: JSON.stringify({ amount_inr: amtNum }),
      })
      setBanner({
        type: 'ok',
        text: `Updated ${updated.fee_type === 'hostel_fee' ? 'Hostel Fee' : 'College Fee'} for ${updated.student_name} to ₹${updated.amount_inr.toLocaleString('en-IN')}.`,
      })
      setEditingFeeId(null)
      setEditAmount('')
      await loadPayments()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update fee.' })
    } finally {
      setSaving(false)
    }
  }

  const filteredStudents = students.filter((s) => {
    const q = studentQuery.trim().toLowerCase()
    if (!q) return true
    return (
      s.full_name.toLowerCase().includes(q) ||
      s.usn.toLowerCase().includes(q) ||
      s.department_code.toLowerCase().includes(q) ||
      `sem ${s.semester || ''}`.includes(q)
    )
  })

  const visibleRows = rows.filter((r) => {
    const q = tableSearch.trim().toLowerCase()
    if (!q) return true
    return (
      r.student_name.toLowerCase().includes(q) ||
      r.student_usn.toLowerCase().includes(q) ||
      r.department_code.toLowerCase().includes(q) ||
      (r.receipt_number || '').toLowerCase().includes(q) ||
      (r.utr_number || '').toLowerCase().includes(q)
    )
  })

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

      {banner && (
        <div
          className={`px-4 py-2.5 rounded-md border text-xs font-medium flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {role === 'admin' && (
        <form
          onSubmit={handleSetFee}
          className="relative z-40 bg-white border border-slate-200 rounded-md p-4 shadow-sm space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <PlusCircle className="w-4 h-4 text-blue-900" />
            <span>Set or Change Student Fee (College / Hostel)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
            <div className="relative md:col-span-2">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={studentQuery}
                  onFocus={() => setStudentDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setStudentDropdownOpen(false), 150)}
                  onChange={(e) => {
                    setStudentQuery(e.target.value)
                    setSelectedStudentId('')
                    setStudentDropdownOpen(true)
                  }}
                  placeholder="Search student by name, USN, or dept..."
                  className="w-full pl-8 pr-8 py-2 border border-slate-300 rounded-md bg-white"
                />
                {(studentQuery || selectedStudentId) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudentQuery('')
                      setSelectedStudentId('')
                      setStudentDropdownOpen(true)
                    }}
                    className="absolute right-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear student search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {studentDropdownOpen && (
                <div className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-300 rounded-md shadow-xl">
                  {filteredStudents.length === 0 ? (
                    <div className="px-3 py-2 text-slate-500">No matching students found.</div>
                  ) : (
                    filteredStudents.slice(0, 50).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSelectedStudentId(String(s.id))
                          setStudentQuery(`${s.full_name} (${s.usn}) · ${s.department_code} Sem ${s.semester || '-'}`)
                          setStudentDropdownOpen(false)
                        }}
                        className={`w-full text-left px-3 py-2 hover:bg-slate-100 cursor-pointer flex items-center justify-between gap-2 ${
                          String(s.id) === selectedStudentId ? 'bg-slate-100 font-semibold' : ''
                        }`}
                      >
                        <span className="truncate text-slate-900">
                          {s.full_name} <span className="font-mono text-slate-600">({s.usn})</span>
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-500">
                          {s.department_code} · Sem {s.semester || '-'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <select
              value={feeType}
              onChange={(e) => setFeeType(e.target.value as 'college_fee' | 'hostel_fee')}
              className="px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="college_fee">College Fee</option>
              <option value="hostel_fee">Hostel Fee</option>
            </select>
            <input
              type="number"
              min="1"
              step="0.01"
              placeholder="Amount (₹)"
              value={feeAmount}
              onChange={(e) => setFeeAmount(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-md bg-white"
              required
            />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Year (2026-27)"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-24 px-2.5 py-2 border border-slate-300 rounded-md bg-white"
              />
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-3 py-2 bg-slate-900 text-white rounded-md font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Fee'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="relative z-10 bg-white border border-slate-200 rounded-md p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <CreditCard className="w-4 h-4 text-blue-900" />
          <span>{headingTitle}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Search name, USN, receipt..."
              className="pl-8 pr-7 py-1.5 border border-slate-300 rounded-md bg-white w-52"
            />
            {tableSearch && (
              <button
                type="button"
                onClick={() => setTableSearch('')}
                className="absolute right-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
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
                {role === 'admin' && <th className="px-4 py-2.5 font-medium">Edit Fee</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={role === 'admin' ? 10 : 9} className="px-4 py-6 text-center text-slate-500">
                    Loading fee payment records...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={role === 'admin' ? 10 : 9} className="px-4 py-6 text-center text-slate-500">
                    No student payment records found for this scope.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r) => (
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
                      {editingFeeId === r.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="1"
                            step="0.01"
                            value={editAmount}
                            onChange={(e) => setEditAmount(e.target.value)}
                            className="w-24 px-2 py-1 border border-slate-400 rounded bg-white text-xs font-normal"
                            autoFocus
                          />
                        </div>
                      ) : (
                        <>
                          <div>
                            ₹{(r.paid_amount_inr || 0).toLocaleString('en-IN')} / ₹{r.amount_inr.toLocaleString('en-IN')}
                          </div>
                          {r.remaining_amount_inr > 0 && (r.paid_amount_inr || 0) > 0 && (
                            <div className="text-[10px] text-amber-700 font-normal">
                              Rem: ₹{r.remaining_amount_inr.toLocaleString('en-IN')}
                            </div>
                          )}
                        </>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge
                        value={
                          r.status === 'Paid' ? 'Completed' : (r.paid_amount_inr || 0) > 0 ? 'In Progress' : 'Pending'
                        }
                      />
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
                    {role === 'admin' && (
                      <td className="px-4 py-2.5">
                        {editingFeeId === r.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => saveEdit(r.id)}
                              className="inline-flex items-center justify-center p-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                              title="Save"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelEdit}
                              className="inline-flex items-center justify-center p-1.5 rounded bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEdit(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                      </td>
                    )}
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
