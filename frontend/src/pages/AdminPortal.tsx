import React, { useCallback, useEffect, useState } from 'react'
import { Award, Banknote, Building2, ClipboardList, CreditCard, Eye, FileText, Shield, UserCog, UserPlus, Users, Wallet } from 'lucide-react'
import { AdminPlacementScorecardsPanel } from '../components/AdminPlacementScorecardsPanel'
import { AdminUserManagementPanel } from '../components/AdminUserManagementPanel'
import { AppShell, type SidebarItem } from '../components/AppShell'
import { BulkStudentCreationPanel } from '../components/BulkStudentCreationPanel'
import { RequestDetailModal } from '../components/RequestDetailModal'
import { StaffPaymentsPanel } from '../components/StaffPaymentsPanel'
import { StatusBadge } from '../components/StatusBadge'
import { useAuth } from '../hooks/useAuth'
import { apiRequest } from '../services/api'
import type { AuditLogEntry, GrievanceRequestItem } from '../types'

const NAV_ITEMS: SidebarItem[] = [
  { id: 'all', label: 'All Incoming Requests', icon: Building2 },
  { id: 'student_fee', label: 'Student Fee Issues', icon: CreditCard },
  { id: 'student_doc', label: 'Student Documents', icon: Award },
  { id: 'faculty_salary', label: 'Faculty Salary Issues', icon: Users },
  { id: 'hod_salary', label: 'HOD Salary Issues', icon: Banknote },
  { id: 'manage_users', label: 'Manage Logins (Create/Delete)', icon: UserCog },
  { id: 'bulk_students', label: 'Bulk Student Creation', icon: UserPlus },
  { id: 'payments', label: 'Student Payments', icon: Wallet },
  { id: 'placement_scores', label: 'Placement Scorecards', icon: Award },
  { id: 'history', label: 'Request History', icon: ClipboardList },
  { id: 'audit', label: 'Audit Logs', icon: Shield },
]

export function AdminPortal() {
  const { user } = useAuth()
  const [activeNav, setActiveNav] = useState('all')
  const [requests, setRequests] = useState<GrievanceRequestItem[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])
  const [deptFilter, setDeptFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [remarksMap, setRemarksMap] = useState<Record<number, string>>({})
  const [nextStatusMap, setNextStatusMap] = useState<Record<number, string>>({})
  const [docUploadMap, setDocUploadMap] = useState<Record<number, File | null>>({})
  const [selectedReq, setSelectedReq] = useState<GrievanceRequestItem | null>(null)
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const loadData = useCallback(async () => {
    const params = new URLSearchParams()
    if (deptFilter) params.set('department_code', deptFilter)
    if (statusFilter) params.set('status_filter', statusFilter)
    if (dateFilter) {
      params.set('date_from', dateFilter)
      params.set('date_to', dateFilter)
    }
    const [reqs, audits] = await Promise.all([
      apiRequest<GrievanceRequestItem[]>(`/api/requests?${params.toString()}`),
      apiRequest<AuditLogEntry[]>('/api/audit-logs'),
    ])
    setRequests(reqs)
    setAuditLogs(audits)
  }, [deptFilter, statusFilter, dateFilter])

  useEffect(() => {
    loadData()
  }, [loadData])

  const isResolved = (status: string) => ['Approved', 'Rejected', 'Completed'].includes(status)
  const activeRequests = requests.filter((r) => !isResolved(r.status))
  const historyRequests = requests.filter((r) => isResolved(r.status))

  const studentFeeReqs = activeRequests.filter((r) => r.requester_role === 'student' && r.category === 'fee_issue')
  const studentDocReqs = activeRequests.filter((r) => r.requester_role === 'student' && r.category === 'document_request')
  const facultySalaryReqs = activeRequests.filter((r) => r.requester_role === 'faculty' && r.category === 'salary_issue')
  const hodSalaryReqs = activeRequests.filter((r) => r.requester_role === 'hod' && r.category === 'salary_issue')

  const displayedRequests =
    activeNav === 'student_fee'
      ? studentFeeReqs
      : activeNav === 'student_doc'
        ? studentDocReqs
        : activeNav === 'faculty_salary'
          ? facultySalaryReqs
          : activeNav === 'hod_salary'
            ? hodSalaryReqs
            : activeNav === 'history'
              ? historyRequests
              : activeRequests

  const handleUpdate = async (reqId: number) => {
    setBanner(null)
    const nextStatus = nextStatusMap[reqId] || 'Completed'
    const form = new FormData()
    form.append('new_status', nextStatus)
    form.append('remarks', remarksMap[reqId] || `Updated to ${nextStatus} by Administration`)
    if (docUploadMap[reqId]) {
      form.append('response_doc', docUploadMap[reqId]!)
    }

    try {
      const updated = await apiRequest<GrievanceRequestItem>(`/api/requests/${reqId}/decision`, {
        method: 'POST',
        body: form,
      })
      setBanner({ type: 'ok', text: `Request ${updated.request_code} updated to ${updated.status}.` })
      setDocUploadMap((prev) => ({ ...prev, [reqId]: null }))
      await loadData()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Update failed' })
    }
  }

  return (
    <AppShell
      title="Administration Department Portal"
      subtitle={`${user?.full_name} · Central Fee, Document & Salary Grievance Management`}
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
    >
      <div className="space-y-6">
        {/* 4 Category Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setActiveNav('student_fee')}
            className="bg-white border border-slate-200 hover:border-blue-900 rounded-md p-4 shadow-sm text-left"
          >
            <div className="text-xs text-slate-500">1. Student Fee Issues</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900">{studentFeeReqs.length}</div>
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('student_doc')}
            className="bg-white border border-slate-200 hover:border-blue-900 rounded-md p-4 shadow-sm text-left"
          >
            <div className="text-xs text-slate-500">2. Student Document Requests</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900">{studentDocReqs.length}</div>
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('faculty_salary')}
            className="bg-white border border-slate-200 hover:border-blue-900 rounded-md p-4 shadow-sm text-left"
          >
            <div className="text-xs text-slate-500">3. Faculty Salary Issues</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900">{facultySalaryReqs.length}</div>
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('hod_salary')}
            className="bg-white border border-slate-200 hover:border-blue-900 rounded-md p-4 shadow-sm text-left"
          >
            <div className="text-xs text-slate-500">4. HOD Salary Issues</div>
            <div className="mt-1.5 text-2xl font-semibold text-slate-900">{hodSalaryReqs.length}</div>
          </button>
        </div>

        {banner && (
          <div
            className={`p-3.5 text-xs rounded-md border ${
              banner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {banner.text}
          </div>
        )}

        {activeNav === 'manage_users' ? (
          <AdminUserManagementPanel />
        ) : activeNav === 'bulk_students' ? (
          <BulkStudentCreationPanel />
        ) : activeNav === 'payments' ? (
          <StaffPaymentsPanel role="admin" />
        ) : activeNav === 'placement_scores' ? (
          <AdminPlacementScorecardsPanel />
        ) : activeNav !== 'audit' ? (
          <>
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-slate-700">Filters:</span>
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
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Completed">Completed</option>
              </select>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-md"
              />
              {(deptFilter || statusFilter || dateFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setDeptFilter('')
                    setStatusFilter('')
                    setDateFilter('')
                  }}
                  className="text-blue-900 hover:underline"
                >
                  Clear Filters
                </button>
              )}
            </div>

            {/* Requests Queue */}
            <div className="space-y-3">
              {displayedRequests.length === 0 ? (
                <div className="p-6 text-xs text-slate-500 bg-white border border-slate-200 rounded-md">
                  No incoming administrative requests match the selected filters.
                </div>
              ) : (
                displayedRequests.map((r) => (
                  <div key={r.id} className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-blue-900">{r.request_code}</span>
                          <StatusBadge value={r.status} />
                          <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded uppercase text-[11px] font-medium text-slate-700">
                            {r.requester_role} · {r.department_code}
                          </span>
                          <span className="px-2 py-0.5 bg-blue-50 border border-blue-200 rounded text-[11px] text-blue-900">
                            {r.sub_type}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-slate-900">
                          {r.requester_name} ({r.requester_identifier}) — {r.title}
                        </h3>
                        <p className="mt-1 text-slate-600">{r.description}</p>
                        {r.ai_summary && (
                          <p className="mt-1.5 text-[11px] text-blue-900 bg-blue-50 border border-blue-200 rounded px-2 py-1 inline-block">
                            {r.ai_summary}
                          </p>
                        )}
                      </div>
                      <div className="text-right text-slate-500 space-y-1">
                        <div>{new Date(r.created_at).toLocaleString()}</div>
                        <button
                          type="button"
                          onClick={() => setSelectedReq(r)}
                          className="inline-flex items-center gap-1 text-blue-900 hover:underline font-medium"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect & History</span>
                        </button>
                      </div>
                    </div>

                    {activeNav !== 'history' ? (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 items-center">
                        <select
                          value={nextStatusMap[r.id] || 'Completed'}
                          onChange={(e) => setNextStatusMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                          className="lg:col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="In Progress">In Progress</option>
                          <option value="Approved">Approved</option>
                          <option value="Completed">Completed</option>
                          <option value="Rejected">Rejected</option>
                        </select>
                        <input
                          type="text"
                          value={remarksMap[r.id] ?? r.remarks ?? ''}
                          onChange={(e) => setRemarksMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                          placeholder="Add administration remarks / response..."
                          className="lg:col-span-5 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                        />
                        <label className="lg:col-span-3 flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-md bg-slate-50 cursor-pointer truncate">
                          <FileText className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                          <span className="truncate text-slate-700">
                            {docUploadMap[r.id]?.name || r.response_doc_name || 'Upload document (optional)'}
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) =>
                              setDocUploadMap((prev) => ({ ...prev, [r.id]: e.target.files?.[0] || null }))
                            }
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleUpdate(r.id)}
                          className="lg:col-span-2 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                        >
                          Update Request
                        </button>
                      </div>
                    ) : (
                      r.remarks && (
                        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-slate-700">
                          <strong>Administration Remarks:</strong> {r.remarks}
                        </div>
                      )
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
              <Shield className="w-4 h-4 text-blue-900" />
              <h2 className="text-sm font-semibold text-slate-900">System Audit Logs</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Role</th>
                    <th className="px-4 py-2.5 font-medium">Action</th>
                    <th className="px-4 py-2.5 font-medium">Entity</th>
                    <th className="px-4 py-2.5 font-medium">Details</th>
                    <th className="px-4 py-2.5 font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {auditLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 uppercase font-mono">{a.actor_role}</td>
                      <td className="px-4 py-2.5 font-mono text-blue-900">{a.action}</td>
                      <td className="px-4 py-2.5 font-mono">{a.entity_id || a.entity_type}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-md truncate">{a.details_json}</td>
                      <td className="px-4 py-2.5 text-slate-500">{new Date(a.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <RequestDetailModal request={selectedReq} onClose={() => setSelectedReq(null)} />
    </AppShell>
  )
}
