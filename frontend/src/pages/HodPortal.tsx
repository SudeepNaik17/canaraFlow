import React, { useCallback, useEffect, useState } from 'react'
import { Banknote, BookOpen, Bot, CheckCircle2, ClipboardList, CreditCard, Eye, FileSpreadsheet, GraduationCap, LayoutDashboard, UserCheck, Users, XCircle } from 'lucide-react'
import { AppShell, type SidebarItem } from '../components/AppShell'
import { HodBulkMarksPanel } from '../components/HodBulkMarksPanel'
import { HodCourseAllocationPanel } from '../components/HodCourseAllocationPanel'
import { HodDepartmentStudentsPanel } from '../components/HodDepartmentStudentsPanel'
import { HodMentorAllocationPanel } from '../components/HodMentorAllocationPanel'
import { PortalAssistantPanel } from '../components/PortalAssistantPanel'
import { RequestDetailModal } from '../components/RequestDetailModal'
import { StaffPaymentsPanel } from '../components/StaffPaymentsPanel'
import { StatusBadge } from '../components/StatusBadge'
import { useAuth } from '../hooks/useAuth'
import { apiRequest } from '../services/api'
import type { DepartmentCode, GrievanceRequestItem } from '../types'

const DEPARTMENTS: DepartmentCode[] = ['CSE', 'AIML', 'IS', 'EC']

const SALARY_TYPES = [
  'Salary not credited',
  'Salary discrepancies',
  'Payslip requests',
  'Salary deductions',
  'Other salary-related grievances',
]

const NAV_ITEMS: SidebarItem[] = [
  { id: 'overview', label: 'Department Overview', icon: LayoutDashboard },
  { id: 'student_requests', label: 'Student Requests', icon: GraduationCap },
  { id: 'faculty_requests', label: 'Faculty Requests', icon: Users },
  { id: 'dept_students', label: 'Department Students', icon: GraduationCap },
  { id: 'mentor_allocation', label: 'Mentor Allocation', icon: UserCheck },
  { id: 'course_allocation', label: 'Course Allocation', icon: BookOpen },
  { id: 'upload_marks', label: 'Upload Student Marks', icon: FileSpreadsheet },
  { id: 'payments', label: 'Department Payments', icon: CreditCard },
  { id: 'salary', label: 'Salary-Related Issues', icon: Banknote },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'history', label: 'Department History', icon: ClipboardList },
]

export function HodPortal() {
  const { user } = useAuth()
  const [activeNav, setActiveNav] = useState('overview')
  const [requests, setRequests] = useState<GrievanceRequestItem[]>([])
  const [selectedDeptView, setSelectedDeptView] = useState<DepartmentCode>((user?.department_code as DepartmentCode) || 'CSE')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [remarksMap, setRemarksMap] = useState<Record<number, string>>({})
  const [selectedReq, setSelectedReq] = useState<GrievanceRequestItem | null>(null)
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // HOD Salary issue form
  const [salaryType, setSalaryType] = useState(SALARY_TYPES[0])
  const [salaryDesc, setSalaryDesc] = useState('')
  const [salaryFile, setSalaryFile] = useState<File | null>(null)

  const loadRequests = useCallback(async () => {
    const rows = await apiRequest<GrievanceRequestItem[]>('/api/requests')
    setRequests(rows)
  }, [])

  useEffect(() => {
    loadRequests()
  }, [loadRequests])

  const deptIncoming = requests.filter(
    (r) => r.assigned_authority === 'HOD' && r.assigned_department === user?.department_code,
  )
  const deptActive = deptIncoming.filter((r) => ['Submitted', 'Pending', 'In Progress'].includes(r.status))
  const deptHistory = deptIncoming.filter((r) => ['Approved', 'Rejected', 'Completed'].includes(r.status))
  const studentLeaves = deptActive.filter((r) => r.requester_role === 'student')
  const facultyLeaves = deptActive.filter((r) => r.requester_role === 'faculty')
  const mySalaryRequests = requests.filter((r) => r.requester_user_id === user?.id && r.category === 'salary_issue')

  const pendingCount = deptIncoming.filter((r) => ['Submitted', 'Pending', 'In Progress'].includes(r.status)).length
  const approvedCount = deptIncoming.filter((r) => r.status === 'Approved').length
  const rejectedCount = deptIncoming.filter((r) => r.status === 'Rejected').length

  const handleDecision = async (reqId: number, newStatus: 'Approved' | 'Rejected') => {
    setBanner(null)
    const form = new FormData()
    form.append('new_status', newStatus)
    form.append('remarks', remarksMap[reqId] || `${newStatus} by ${user?.department_code} HOD`)
    try {
      const updated = await apiRequest<GrievanceRequestItem>(`/api/requests/${reqId}/decision`, {
        method: 'POST',
        body: form,
      })
      setBanner({ type: 'ok', text: `Request ${updated.request_code} marked as ${updated.status}.` })
      await loadRequests()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Decision failed' })
    }
  }

  const handleSalarySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBanner(null)
    const form = new FormData()
    form.append('category', 'salary_issue')
    form.append('department_code', user?.department_code || 'CSE')
    form.append('sub_type', salaryType)
    form.append('description', salaryDesc)
    if (salaryFile) form.append('supporting_doc', salaryFile)
    try {
      const created = await apiRequest<GrievanceRequestItem>('/api/requests', { method: 'POST', body: form })
      setBanner({
        type: 'ok',
        text: `Salary grievance ${created.request_code} automatically forwarded to Administration Department.`,
      })
      setSalaryDesc('')
      setSalaryFile(null)
      await loadRequests()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Submission failed' })
    }
  }

  const filterByStatus = (rows: GrievanceRequestItem[]) => {
    if (statusFilter === 'ALL') return rows
    return rows.filter((r) => r.status === statusFilter)
  }

  const renderApprovalCards = (rows: GrievanceRequestItem[], emptyLabel: string) => {
    const filtered = filterByStatus(rows)
    if (filtered.length === 0) {
      return <div className="p-6 text-xs text-slate-500 bg-white border border-slate-200 rounded-md">{emptyLabel}</div>
    }
    return (
      <div className="space-y-3">
        {filtered.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-blue-900">{r.request_code}</span>
                  <StatusBadge value={r.status} />
                  <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                    {r.request_kind || r.sub_type}
                  </span>
                </div>
                <h3 className="mt-1.5 text-sm font-semibold text-slate-900">
                  {r.requester_name} ({r.requester_identifier}) · {r.semester_or_designation || r.department_code}
                </h3>
                <p className="mt-1 text-slate-600">{r.description}</p>
                {r.ai_summary && (
                  <p className="mt-1.5 text-[11px] text-blue-900 bg-blue-50 border border-blue-200 rounded px-2 py-1 inline-block">
                    {r.ai_summary}
                  </p>
                )}
              </div>
              <div className="text-right text-slate-500 space-y-1">
                {r.from_date && (
                  <div className="font-mono text-slate-800">
                    {r.from_date} to {r.to_date}
                  </div>
                )}
                <div>Submitted: {new Date(r.created_at).toLocaleDateString()}</div>
                <button
                  type="button"
                  onClick={() => setSelectedReq(r)}
                  className="inline-flex items-center gap-1 text-blue-900 hover:underline font-medium"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Details & Docs</span>
                </button>
              </div>
            </div>

            {['Submitted', 'Pending', 'In Progress'].includes(r.status) ? (
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  value={remarksMap[r.id] || ''}
                  onChange={(e) => setRemarksMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  placeholder="Add HOD remarks for approval or rejection..."
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => handleDecision(r.id, 'Approved')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDecision(r.id, 'Rejected')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject</span>
                </button>
              </div>
            ) : (
              r.remarks && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-slate-700">
                  <strong>Remarks:</strong> {r.remarks}
                </div>
              )
            )}
          </div>
        ))}
      </div>
    )
  }

  return (
    <AppShell
      title={`HOD Portal — ${user?.department_code} Department`}
      subtitle={`${user?.full_name} · ${user?.designation || 'Head of Department'}`}
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
    >
      <div className="space-y-6">
        {/* Department Dropdown & Status Filter */}
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="font-medium text-slate-700">Department Scope:</label>
            <select
              value={selectedDeptView}
              onChange={(e) => setSelectedDeptView(e.target.value as DepartmentCode)}
              className="px-3 py-1.5 border border-slate-300 rounded-md bg-white font-medium"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d} disabled={d !== user?.department_code}>
                  {d} {d === user?.department_code ? '(Your Department)' : '(Restricted)'}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">Status:</span>
            {['ALL', 'Pending', 'Approved', 'Rejected'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded border text-xs ${
                  statusFilter === st ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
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

        {activeNav === 'overview' && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
                <div className="text-xs text-slate-500">Pending ({user?.department_code})</div>
                <div className="mt-1.5 text-2xl font-semibold text-amber-700">{pendingCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
                <div className="text-xs text-slate-500">Approved</div>
                <div className="mt-1.5 text-2xl font-semibold text-emerald-700">{approvedCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
                <div className="text-xs text-slate-500">Rejected</div>
                <div className="mt-1.5 text-2xl font-semibold text-red-700">{rejectedCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
                <div className="text-xs text-slate-500">My Salary Requests</div>
                <div className="mt-1.5 text-2xl font-semibold text-blue-900">{mySalaryRequests.length}</div>
              </div>
            </div>
            {renderApprovalCards(deptActive, `No pending ${user?.department_code} requests match the selected filter.`)}
          </>
        )}

        {activeNav === 'student_requests' &&
          renderApprovalCards(studentLeaves, `No student leave/permission requests in ${user?.department_code}.`)}

        {activeNav === 'faculty_requests' &&
          renderApprovalCards(facultyLeaves, `No faculty leave/permission requests in ${user?.department_code}.`)}

        {activeNav === 'salary' && (
          <div className="space-y-6">
            <form onSubmit={handleSalarySubmit} className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">HOD Salary-Related Issues</h2>
                <p className="text-xs text-slate-500">Automatically forwarded to the Administration Department.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Grievance Type</label>
                  <select value={salaryType} onChange={(e) => setSalaryType(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                    {SALARY_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Supporting Document (Optional)</label>
                  <input type="file" onChange={(e) => setSalaryFile(e.target.files?.[0] || null)} className="w-full text-xs text-slate-600 pt-1" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Details</label>
                <textarea rows={3} required value={salaryDesc} onChange={(e) => setSalaryDesc(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              </div>
              <button type="submit" className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md">
                Forward to Administration
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">Tracked HOD Salary Requests</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Request ID</th>
                      <th className="px-4 py-2.5 font-medium">Issue</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Admin Remarks</th>
                      <th className="px-4 py-2.5 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {mySalaryRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-mono font-semibold text-blue-900">{r.request_code}</td>
                        <td className="px-4 py-3 font-medium">{r.title}</td>
                        <td className="px-4 py-3"><StatusBadge value={r.status} /></td>
                        <td className="px-4 py-3 text-slate-600">{r.remarks || '-'}</td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => setSelectedReq(r)} className="text-blue-900 hover:underline">View</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeNav === 'dept_students' && <HodDepartmentStudentsPanel />}

        {activeNav === 'mentor_allocation' && <HodMentorAllocationPanel />}

        {activeNav === 'course_allocation' && <HodCourseAllocationPanel />}

        {activeNav === 'upload_marks' && <HodBulkMarksPanel />}

        {activeNav === 'payments' && <StaffPaymentsPanel role="hod" />}

        {activeNav === 'assistant' && <PortalAssistantPanel role="hod" onRequestCreated={loadRequests} />}

        {activeNav === 'history' &&
          renderApprovalCards(deptHistory, `No completed request history in ${user?.department_code}.`)}
      </div>

      <RequestDetailModal request={selectedReq} onClose={() => setSelectedReq(null)} />
    </AppShell>
  )
}
