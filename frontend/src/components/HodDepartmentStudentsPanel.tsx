import React, { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Cpu, Eye, Search, Users, X } from 'lucide-react'
import { apiRequest } from '../services/api'
import type { DepartmentAnalytics, StudentAcademicProfile } from '../types'

const STATUS_BADGE: Record<string, string> = {
  'Good Standing': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Needs Improvement': 'bg-amber-50 text-amber-800 border-amber-200',
  'Attendance Shortage': 'bg-amber-50 text-amber-900 border-amber-300',
  'At Risk': 'bg-red-50 text-red-800 border-red-200',
}

export function HodDepartmentStudentsPanel() {
  const [students, setStudents] = useState<StudentAcademicProfile[]>([])
  const [analytics, setAnalytics] = useState<DepartmentAnalytics | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [selected, setSelected] = useState<StudentAcademicProfile | null>(null)
  const [editMarkId, setEditMarkId] = useState<number | null>(null)
  const [editVal, setEditVal] = useState('')
  const [editReason, setEditReason] = useState('')
  const [msg, setMsg] = useState('')

  const loadData = useCallback(async () => {
    const [stuList, deptAnalytics] = await Promise.all([
      apiRequest<StudentAcademicProfile[]>('/api/hod/students'),
      apiRequest<DepartmentAnalytics>('/api/hod/department-analytics'),
    ])
    setStudents(stuList)
    setAnalytics(deptAnalytics)
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const filtered = students.filter((s) => {
    if (statusFilter && s.academic_status !== statusFilter) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      s.student_name.toLowerCase().includes(q) ||
      s.usn.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q)
    )
  })

  const openDetail = async (id: number) => {
    const detail = await apiRequest<StudentAcademicProfile>(`/api/hod/students/${id}`)
    setSelected(detail)
    setEditMarkId(null)
    setMsg('')
  }

  const handleSaveCorrection = async (markId: number) => {
    setMsg('')
    try {
      await apiRequest(`/api/hod/marks/${markId}`, {
        method: 'PATCH',
        body: JSON.stringify({ marks_obtained: Number(editVal), reason: editReason }),
      })
      setMsg('Mark corrected and recorded in audit log.')
      setEditMarkId(null)
      setEditReason('')
      if (selected) {
        const refreshed = await apiRequest<StudentAcademicProfile>(`/api/hod/students/${selected.student_id}`)
        setSelected(refreshed)
      }
      await loadData()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Correction failed')
    }
  }

  return (
    <div className="space-y-6">
      {/* Performance Monitoring Agent Summary */}
      {analytics && (
        <div className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-900" />
              <h3 className="text-sm font-semibold text-slate-900">
                Performance Monitoring Agent — {analytics.department_code} Analytics
              </h3>
            </div>
            <span className="text-xs font-mono text-slate-500">
              Dept Avg: {analytics.department_average_percentage !== null ? `${analytics.department_average_percentage}%` : 'N/A'}
            </span>
          </div>
          <p className="text-xs text-slate-700">{analytics.summary}</p>
          {analytics.students_requiring_attention.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>Students Requiring Attention:</strong>{' '}
                {analytics.students_requiring_attention
                  .map((s) => `${s.student_name} (${s.usn} — ${s.academic_status})`)
                  .join(', ')}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Student Name, USN, or Email..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="">All Academic Statuses</option>
          <option value="Good Standing">Good Standing</option>
          <option value="Needs Improvement">Needs Improvement</option>
          <option value="Attendance Shortage">Attendance Shortage</option>
          <option value="At Risk">At Risk</option>
        </select>
      </div>

      {/* Department Students Table */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-900" />
          <h2 className="text-sm font-semibold text-slate-900">Department Students ({filtered.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Student Name</th>
                <th className="px-4 py-2.5 font-medium">USN</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Dept</th>
                <th className="px-4 py-2.5 font-medium">Sem</th>
                <th className="px-4 py-2.5 font-medium">Attendance</th>
                <th className="px-4 py-2.5 font-medium">Performance</th>
                <th className="px-4 py-2.5 font-medium">Academic Status</th>
                <th className="px-4 py-2.5 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-slate-500">
                    No students found in your department.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.student_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{s.student_name}</td>
                    <td className="px-4 py-3 font-mono text-blue-900">{s.usn}</td>
                    <td className="px-4 py-3 text-slate-600">{s.email}</td>
                    <td className="px-4 py-3 font-mono">{s.department_code}</td>
                    <td className="px-4 py-3">Sem {s.current_semester}</td>
                    <td className="px-4 py-3 font-mono">
                      {s.attendance_percentage !== null ? `${s.attendance_percentage}%` : 'N/A'}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">
                      {s.overall_performance !== null ? `${s.overall_performance}%` : 'N/A'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 border rounded text-[11px] font-medium ${STATUS_BADGE[s.academic_status] || ''}`}>
                        {s.academic_status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openDetail(s.student_id)}
                        className="inline-flex items-center gap-1 text-blue-900 hover:underline font-medium"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student Details Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-md shadow-xl max-w-3xl w-full max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {selected.student_name} ({selected.usn})
                </h3>
                <p className="text-xs text-slate-500">
                  {selected.department_code} · Semester {selected.current_semester} · {selected.email}
                </p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {msg && <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-emerald-900">{msg}</div>}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-500">Attendance</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">
                    {selected.attendance_percentage !== null ? `${selected.attendance_percentage}%` : 'N/A'}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-500">Overall Performance</div>
                  <div className="mt-1 text-lg font-semibold text-blue-900">
                    {selected.overall_performance !== null ? `${selected.overall_performance}%` : 'N/A'}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-500">Semesters Recorded</div>
                  <div className="mt-1 text-lg font-semibold text-slate-900">{selected.semester_summary.length}</div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-slate-500">Academic Status</div>
                  <div className="mt-1 font-semibold text-slate-900">{selected.academic_status}</div>
                </div>
              </div>

              {/* Subject-wise Marks with Correction Workflow */}
              <div>
                <h4 className="font-semibold text-slate-900 mb-2">Subject-wise Marks & Correction</h4>
                <table className="w-full text-left border border-slate-200">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Subject</th>
                      <th className="px-3 py-2">Assessment</th>
                      <th className="px-3 py-2">Marks</th>
                      <th className="px-3 py-2">Published</th>
                      <th className="px-3 py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {selected.marks.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-slate-500">No marks recorded yet.</td>
                      </tr>
                    ) : (
                      selected.marks.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2 font-medium">{m.course_code} · {m.course_name}</td>
                          <td className="px-3 py-2">{m.assessment_type}</td>
                          <td className="px-3 py-2 font-mono">{m.marks_obtained} / {m.maximum_marks} ({m.percentage}%)</td>
                          <td className="px-3 py-2">{m.is_published ? 'Yes' : 'Draft'}</td>
                          <td className="px-3 py-2">
                            {editMarkId === m.id ? (
                              <div className="flex flex-col gap-1.5">
                                <input
                                  type="number"
                                  value={editVal}
                                  onChange={(e) => setEditVal(e.target.value)}
                                  placeholder="New marks"
                                  className="px-2 py-1 border border-slate-300 rounded w-24"
                                />
                                <input
                                  type="text"
                                  value={editReason}
                                  onChange={(e) => setEditReason(e.target.value)}
                                  placeholder="Audit reason..."
                                  className="px-2 py-1 border border-slate-300 rounded"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveCorrection(m.id)}
                                  className="px-2 py-1 bg-slate-900 text-white rounded text-[11px]"
                                >
                                  Save Correction
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditMarkId(m.id)
                                  setEditVal(String(m.marks_obtained))
                                }}
                                className="text-blue-900 hover:underline"
                              >
                                Correct
                              </button>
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
        </div>
      )}
    </div>
  )
}
