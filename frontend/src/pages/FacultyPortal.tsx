import React, { useCallback, useEffect, useState } from 'react'
import { Banknote, Bot, CalendarPlus, ClipboardList, CreditCard, Eye, GraduationCap, LayoutDashboard, Users } from 'lucide-react'
import { AppShell, type SidebarItem } from '../components/AppShell'
import { FacultyAcademicManagementPanel } from '../components/FacultyAcademicManagementPanel'
import { FacultyMyMenteesPanel } from '../components/FacultyMyMenteesPanel'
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
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'academics', label: 'Academic Management', icon: GraduationCap },
  { id: 'my_mentees', label: 'My Mentees', icon: Users },
  { id: 'payments', label: 'Mentee Payments', icon: CreditCard },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'leave', label: 'Leave / Permission', icon: CalendarPlus },
  { id: 'salary', label: 'Salary-Related Issues', icon: Banknote },
  { id: 'history', label: 'Request History', icon: ClipboardList },
]

export function FacultyPortal() {
  const { user } = useAuth()
  const [activeNav, setActiveNav] = useState('overview')
  const [requests, setRequests] = useState<GrievanceRequestItem[]>([])
  const [selectedReq, setSelectedReq] = useState<GrievanceRequestItem | null>(null)
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Leave / Permission form
  const [facName, setFacName] = useState(user?.full_name || '')
  const [facId, setFacId] = useState(user?.faculty_id || '')
  const [dept, setDept] = useState<DepartmentCode>((user?.department_code as DepartmentCode) || 'CSE')
  const [designation, setDesignation] = useState(user?.designation || 'Assistant Professor')
  const [reqKind, setReqKind] = useState<'Leave' | 'Permission'>('Leave')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [reason, setReason] = useState('')
  const [leaveFile, setLeaveFile] = useState<File | null>(null)

  // Salary form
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

  const submitForm = async (form: FormData, resetFn: () => void) => {
    setBanner(null)
    setSubmitting(true)
    try {
      const created = await apiRequest<GrievanceRequestItem>('/api/requests', { method: 'POST', body: form })
      setBanner({
        type: 'ok',
        text: `Request ${created.request_code} submitted and forwarded to ${created.assigned_authority} (${created.assigned_department}).`,
      })
      resetFn()
      await loadRequests()
      setActiveNav('history')
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Submission failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleLeaveSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const form = new FormData()
    form.append('category', 'leave_permission')
    form.append('department_code', dept)
    form.append('sub_type', reqKind)
    form.append('request_kind', reqKind)
    form.append('requester_name', facName)
    form.append('requester_identifier', facId)
    form.append('semester_or_designation', designation)
    form.append('from_date', fromDate)
    form.append('to_date', toDate)
    form.append('description', reason)
    if (leaveFile) form.append('supporting_doc', leaveFile)
    submitForm(form, () => {
      setFromDate('')
      setToDate('')
      setReason('')
      setLeaveFile(null)
    })
  }

  const handleSalarySubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const form = new FormData()
    form.append('category', 'salary_issue')
    form.append('department_code', dept)
    form.append('sub_type', salaryType)
    form.append('requester_name', facName)
    form.append('requester_identifier', facId)
    form.append('semester_or_designation', designation)
    form.append('description', salaryDesc)
    if (salaryFile) form.append('supporting_doc', salaryFile)
    submitForm(form, () => {
      setSalaryDesc('')
      setSalaryFile(null)
    })
  }

  const pendingCount = requests.filter((r) => ['Submitted', 'Pending', 'In Progress'].includes(r.status)).length
  const approvedCount = requests.filter((r) => ['Approved', 'Completed'].includes(r.status)).length
  const rejectedCount = requests.filter((r) => r.status === 'Rejected').length

  return (
    <AppShell
      title="Faculty Portal"
      subtitle={`${user?.full_name} · ID: ${user?.faculty_id || user?.username} · Department: ${user?.department_code}`}
      navItems={NAV_ITEMS}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
    >
      <div className="space-y-6">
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Total Requests</div>
              <div className="mt-1.5 text-2xl font-semibold text-slate-900">{requests.length}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Pending / In Progress</div>
              <div className="mt-1.5 text-2xl font-semibold text-amber-700">{pendingCount}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Approved / Completed</div>
              <div className="mt-1.5 text-2xl font-semibold text-emerald-700">{approvedCount}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Rejected</div>
              <div className="mt-1.5 text-2xl font-semibold text-red-700">{rejectedCount}</div>
            </div>
          </div>
        )}

        {activeNav === 'academics' && <FacultyAcademicManagementPanel />}

        {activeNav === 'my_mentees' && <FacultyMyMenteesPanel />}

        {activeNav === 'assistant' && <PortalAssistantPanel role="faculty" onRequestCreated={loadRequests} />}

        {activeNav === 'leave' && (
          <form onSubmit={handleLeaveSubmit} className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Faculty Leave / Permission Letter</h2>
              <p className="text-xs text-slate-500">Automatically forwarded to your respective department&apos;s HOD.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Faculty Name</label>
                <input required value={facName} onChange={(e) => setFacName(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Faculty ID</label>
                <input required value={facId} onChange={(e) => setFacId(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select value={dept} onChange={(e) => setDept(e.target.value as DepartmentCode)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
                <input required value={designation} onChange={(e) => setDesignation(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Type of Request</label>
                <select value={reqKind} onChange={(e) => setReqKind(e.target.value as 'Leave' | 'Permission')} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                  <option value="Leave">Leave</option>
                  <option value="Permission">Permission</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Supporting Document (Optional)</label>
                <input type="file" onChange={(e) => setLeaveFile(e.target.files?.[0] || null)} className="w-full text-xs text-slate-600 pt-1" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">From Date</label>
                <input type="date" required value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">To Date</label>
                <input type="date" required value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason</label>
              <textarea rows={3} required value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md">
              {submitting ? 'Submitting...' : `Submit to ${dept} HOD`}
            </button>
          </form>
        )}

        {activeNav === 'salary' && (
          <form onSubmit={handleSalarySubmit} className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Faculty Salary-Related Issues</h2>
              <p className="text-xs text-slate-500">Automatically forwarded to the Administration Department.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Grievance Type</label>
                <select value={salaryType} onChange={(e) => setSalaryType(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                  {SALARY_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select value={dept} onChange={(e) => setDept(e.target.value as DepartmentCode)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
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
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md">
              {submitting ? 'Submitting...' : 'Forward to Administration'}
            </button>
          </form>
        )}

        {activeNav === 'payments' && <StaffPaymentsPanel role="faculty" />}

        {(activeNav === 'overview' || activeNav === 'history') && (
          <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Your Requests & Status History</h2>
              <span className="text-xs text-slate-500">{requests.length} record(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Request ID</th>
                    <th className="px-4 py-2.5 font-medium">Title</th>
                    <th className="px-4 py-2.5 font-medium">Routed To</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Remarks</th>
                    <th className="px-4 py-2.5 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {requests.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-semibold text-blue-900">{r.request_code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.title}</td>
                      <td className="px-4 py-3 text-slate-600">{r.assigned_authority} ({r.assigned_department})</td>
                      <td className="px-4 py-3"><StatusBadge value={r.status} /></td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{r.remarks || '-'}</td>
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => setSelectedReq(r)} className="inline-flex items-center gap-1 text-blue-900 hover:underline font-medium">
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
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
