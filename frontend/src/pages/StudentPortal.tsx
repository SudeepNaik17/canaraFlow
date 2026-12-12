import React, { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Award, BarChart3, BookOpen, Bot, Briefcase, CalendarPlus, ClipboardList, CreditCard, Eye, LayoutDashboard, Wallet } from 'lucide-react'
import { AppShell, type SidebarItem } from '../components/AppShell'
import { PortalAssistantPanel } from '../components/PortalAssistantPanel'
import { RequestDetailModal } from '../components/RequestDetailModal'
import { StatusBadge } from '../components/StatusBadge'
import { StudentAcademicPerformancePanel } from '../components/StudentAcademicPerformancePanel'
import { StudentInternshipsPanel } from '../components/StudentInternshipsPanel'
import { StudentMyAcademicsPanel } from '../components/StudentMyAcademicsPanel'
import { StudentPaymentsPanel } from '../components/StudentPaymentsPanel'
import { useAuth } from '../hooks/useAuth'
import { apiRequest } from '../services/api'
import type { DepartmentCode, GrievanceRequestItem } from '../types'

const DEPARTMENTS: DepartmentCode[] = ['CSE', 'AIML', 'IS', 'EC']

const FEE_TYPES = [
  'Fee payment issues',
  'Fee receipt problems',
  'Scholarship-related queries',
  'Fee payment confirmation',
  'Other fee-related grievances',
]

const DOC_TYPES = [
  'Bonafide Certificate',
  'Study Certificate',
  'Transfer Certificate',
  'Fee Receipt',
  'Other official college documents',
]

const NAV_ITEMS: SidebarItem[] = [
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'my_academics', label: 'My Academics', icon: BookOpen },
  { id: 'performance', label: 'My Academic Performance', icon: BarChart3 },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'leave', label: 'Leave / Permission', icon: CalendarPlus },
  { id: 'fee', label: 'Fee-Related Issues', icon: CreditCard },
  { id: 'documents', label: 'Document Requests', icon: Award },
  { id: 'payments', label: 'Payments (College & Hostel)', icon: Wallet },
  { id: 'internships', label: 'Internships', icon: Briefcase },
  { id: 'history', label: 'My Request History', icon: ClipboardList },
]

export function StudentPortal() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') === 'internships' ? 'internships' : 'overview'
  const [activeNav, setActiveNav] = useState(initialTab)
  const [requests, setRequests] = useState<GrievanceRequestItem[]>([])
  const [selectedReq, setSelectedReq] = useState<GrievanceRequestItem | null>(null)
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Leave / Permission form
  const [stuName, setStuName] = useState(user?.full_name || '')
  const [usn, setUsn] = useState(user?.usn || '')
  const [dept, setDept] = useState<DepartmentCode>((user?.department_code as DepartmentCode) || 'CSE')
  const [semester, setSemester] = useState(String(user?.semester || 1))
  const [reqKind, setReqKind] = useState<'Leave' | 'Permission'>('Leave')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [leaveReason, setLeaveReason] = useState('')
  const [leaveFile, setLeaveFile] = useState<File | null>(null)

  // Fee issue form
  const [feeType, setFeeType] = useState(FEE_TYPES[0])
  const [feeDesc, setFeeDesc] = useState('')
  const [feeFile, setFeeFile] = useState<File | null>(null)

  // Document request form
  const [docType, setDocType] = useState(DOC_TYPES[0])
  const [docDesc, setDocDesc] = useState('')
  const [docFile, setDocFile] = useState<File | null>(null)

  const loadRequests = useCallback(async () => {
    const rows = await apiRequest<GrievanceRequestItem[]>('/api/requests')
    setRequests(rows)
  }, [])

  useEffect(() => {
    loadRequests()
  }, [loadRequests])

  const submitFormData = async (form: FormData, resetFn: () => void) => {
    setBanner(null)
    setSubmitting(true)
    try {
      const created = await apiRequest<GrievanceRequestItem>('/api/requests', {
        method: 'POST',
        body: form,
      })
      setBanner({
        type: 'ok',
        text: `Request ${created.request_code} submitted and automatically forwarded to ${created.assigned_authority} (${created.assigned_department}).`,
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
    form.append('requester_name', stuName)
    form.append('requester_identifier', usn)
    form.append('semester_or_designation', `Semester ${semester}`)
    form.append('from_date', fromDate)
    form.append('to_date', toDate)
    form.append('description', leaveReason)
    if (leaveFile) form.append('supporting_doc', leaveFile)
    submitFormData(form, () => {
      setFromDate('')
      setToDate('')
      setLeaveReason('')
      setLeaveFile(null)
    })
  }

  const handleFeeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const form = new FormData()
    form.append('category', 'fee_issue')
    form.append('department_code', dept)
    form.append('sub_type', feeType)
    form.append('requester_name', stuName)
    form.append('requester_identifier', usn)
    form.append('semester_or_designation', `Semester ${semester}`)
    form.append('description', feeDesc)
    if (feeFile) form.append('supporting_doc', feeFile)
    submitFormData(form, () => {
      setFeeDesc('')
      setFeeFile(null)
    })
  }

  const handleDocSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const form = new FormData()
    form.append('category', 'document_request')
    form.append('department_code', dept)
    form.append('sub_type', docType)
    form.append('requester_name', stuName)
    form.append('requester_identifier', usn)
    form.append('semester_or_designation', `Semester ${semester}`)
    form.append('description', docDesc)
    if (docFile) form.append('supporting_doc', docFile)
    submitFormData(form, () => {
      setDocDesc('')
      setDocFile(null)
    })
  }

  const pendingCount = requests.filter((r) => ['Submitted', 'Pending', 'In Progress'].includes(r.status)).length
  const approvedCount = requests.filter((r) => ['Approved', 'Completed'].includes(r.status)).length
  const rejectedCount = requests.filter((r) => r.status === 'Rejected').length

  return (
    <AppShell
      title="Student Portal"
      subtitle={`${user?.full_name} · USN: ${user?.usn || user?.username} · Department: ${user?.department_code}`}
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
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
                <div className="text-xs text-slate-500">Total Submitted</div>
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => setActiveNav('leave')}
                className="p-5 bg-white border border-slate-200 hover:border-blue-900 rounded-md shadow-sm text-left"
              >
                <CalendarPlus className="w-5 h-5 text-blue-900 mb-2" />
                <div className="text-sm font-semibold text-slate-900">Leave / Permission Letter</div>
                <p className="mt-1 text-xs text-slate-600">Automatically routed to your Department HOD.</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('fee')}
                className="p-5 bg-white border border-slate-200 hover:border-blue-900 rounded-md shadow-sm text-left"
              >
                <CreditCard className="w-5 h-5 text-blue-900 mb-2" />
                <div className="text-sm font-semibold text-slate-900">Fee-Related Issues</div>
                <p className="mt-1 text-xs text-slate-600">Automatically forwarded to Administration Department.</p>
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('documents')}
                className="p-5 bg-white border border-slate-200 hover:border-blue-900 rounded-md shadow-sm text-left"
              >
                <Award className="w-5 h-5 text-blue-900 mb-2" />
                <div className="text-sm font-semibold text-slate-900">Document Requests</div>
                <p className="mt-1 text-xs text-slate-600">Bonafide, Study, TC & Fee Receipts via Administration.</p>
              </button>
            </div>
          </>
        )}

        {activeNav === 'my_academics' && <StudentMyAcademicsPanel />}

        {activeNav === 'performance' && <StudentAcademicPerformancePanel />}

        {activeNav === 'assistant' && <PortalAssistantPanel role="student" onRequestCreated={loadRequests} />}

        {activeNav === 'leave' && (
          <form onSubmit={handleLeaveSubmit} className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Leave / Permission Letter</h2>
              <p className="text-xs text-slate-500">Automatically forwarded to the selected department&apos;s HOD.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Student Name</label>
                <input required value={stuName} onChange={(e) => setStuName(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">USN / Register Number</label>
                <input required value={usn} onChange={(e) => setUsn(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
                <input type="number" min={1} max={8} required value={semester} onChange={(e) => setSemester(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Leave or Permission</label>
              <textarea rows={3} required value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md">
              {submitting ? 'Submitting...' : `Submit to ${dept} HOD`}
            </button>
          </form>
        )}

        {activeNav === 'fee' && (
          <form onSubmit={handleFeeSubmit} className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Fee-Related Issues</h2>
              <p className="text-xs text-slate-500">Automatically forwarded to the Administration Department.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Issue Category</label>
                <select value={feeType} onChange={(e) => setFeeType(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                  {FEE_TYPES.map((t) => (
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Receipt / Proof (Optional)</label>
                <input type="file" onChange={(e) => setFeeFile(e.target.files?.[0] || null)} className="w-full text-xs text-slate-600 pt-1" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Grievance Details & Transaction Reference</label>
              <textarea rows={3} required value={feeDesc} onChange={(e) => setFeeDesc(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md">
              {submitting ? 'Submitting...' : 'Forward to Administration'}
            </button>
          </form>
        )}

        {activeNav === 'documents' && (
          <form onSubmit={handleDocSubmit} className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Other Document Requests</h2>
              <p className="text-xs text-slate-500">Automatically forwarded to the Administration Department.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Requested Document</label>
                <select value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white">
                  {DOC_TYPES.map((t) => (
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
                <input type="file" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="w-full text-xs text-slate-600 pt-1" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Purpose / Additional Details</label>
              <textarea rows={3} required value={docDesc} onChange={(e) => setDocDesc(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md" />
            </div>
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md">
              {submitting ? 'Submitting...' : 'Submit Document Request'}
            </button>
          </form>
        )}

        {activeNav === 'payments' && <StudentPaymentsPanel />}

        {activeNav === 'internships' && <StudentInternshipsPanel />}

        {(activeNav === 'overview' || activeNav === 'history') && (
          <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Submitted Requests & Tracking</h2>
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
                  {requests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                        No requests submitted yet.
                      </td>
                    </tr>
                  ) : (
                    requests.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-blue-900">{r.request_code}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.title}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {r.assigned_authority} ({r.assigned_department})
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={r.status} />
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{r.remarks || '-'}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedReq(r)}
                            className="inline-flex items-center gap-1 text-blue-900 hover:underline font-medium"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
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
