import React, { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, ArrowLeft, Award, CalendarCheck, MessageSquareText, Plus, Search, Trash2, Trophy, Users } from 'lucide-react'
import { apiRequest } from '../services/api'

interface MenteeSummaryRow {
  id: number
  full_name: string
  usn: string
  email: string
  department_code: string
  semester: number
  attendance_percentage: number | null
  overall_marks_percentage: number | null
  alerts: string[]
  status_label: string
}

interface MenteeDetailedReport {
  student: {
    id: number
    full_name: string
    usn: string
    email: string
    department_code: string
    semester: number
  }
  overall_summary: {
    academic_status: string
    overall_attendance_percentage: number | null
    overall_marks_percentage: number | null
    total_subjects: number
    alerts: string[]
  }
  subject_performance: {
    id: number
    course_code: string
    course_name: string
    assessment_type: string
    marks_obtained: number
    maximum_marks: number
    percentage: number
    grade: string
  }[]
  attendance_breakdown: {
    course_id: number
    course_code: string
    course_name: string
    total_classes: number
    attended_classes: number
    absent_classes: number
    on_duty_classes: number
    percentage: number | null
    below_75: boolean
  }[]
  extracurricular_activities: {
    id: number
    activity_name: string
    category: string
    role_or_achievement: string
    event_date: string | null
    remarks: string | null
  }[]
  mentoring_remarks?: {
    id: number
    session_date: string
    topic: string | null
    remarks: string
    action_items: string | null
    follow_up_date: string | null
    mentor_name: string | null
    created_at: string | null
  }[]
}

export function FacultyMyMenteesPanel() {
  const [mentees, setMentees] = useState<MenteeSummaryRow[]>([])
  const [search, setSearch] = useState('')
  const [selectedReport, setSelectedReport] = useState<MenteeDetailedReport | null>(null)
  const [loading, setLoading] = useState(true)

  // Add extracurricular activity state
  const [actName, setActName] = useState('')
  const [actCategory, setActCategory] = useState<'Club' | 'Sports' | 'Event' | 'Achievement'>('Club')
  const [actRole, setActRole] = useState('')
  const [actDate, setActDate] = useState('')
  const [actMsg, setActMsg] = useState('')

  // Mentoring session remarks state
  const [remarkDate, setRemarkDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [remarkTopic, setRemarkTopic] = useState('')
  const [remarkText, setRemarkText] = useState('')
  const [remarkActions, setRemarkActions] = useState('')
  const [remarkFollowUp, setRemarkFollowUp] = useState('')
  const [remarkSaving, setRemarkSaving] = useState(false)
  const [remarkMsg, setRemarkMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const loadMentees = useCallback(async () => {
    setLoading(true)
    try {
      const rows = await apiRequest<MenteeSummaryRow[]>('/api/faculty/my-mentees')
      setMentees(rows)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadMentees()
  }, [loadMentees])

  const openStudentReport = async (studentId: number) => {
    setActMsg('')
    setRemarkMsg(null)
    const report = await apiRequest<MenteeDetailedReport>(`/api/faculty/my-mentees/${studentId}`)
    setSelectedReport(report)
  }

  const handleAddRemark = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedReport) return
    if (!remarkText.trim()) {
      setRemarkMsg({ type: 'err', text: 'Please enter session remarks.' })
      return
    }
    setRemarkSaving(true)
    setRemarkMsg(null)
    try {
      await apiRequest(`/api/faculty/my-mentees/${selectedReport.student.id}/remarks`, {
        method: 'POST',
        body: JSON.stringify({
          session_date: remarkDate || undefined,
          topic: remarkTopic.trim() || undefined,
          remarks: remarkText.trim(),
          action_items: remarkActions.trim() || undefined,
          follow_up_date: remarkFollowUp || undefined,
        }),
      })
      setRemarkTopic('')
      setRemarkText('')
      setRemarkActions('')
      setRemarkFollowUp('')
      setRemarkMsg({ type: 'ok', text: 'Mentoring session remark saved and student notified.' })
      await openStudentReport(selectedReport.student.id)
    } catch (err) {
      setRemarkMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save remark.' })
    } finally {
      setRemarkSaving(false)
    }
  }

  const handleDeleteRemark = async (remarkId: number) => {
    if (!selectedReport) return
    setRemarkMsg(null)
    try {
      await apiRequest(`/api/faculty/my-mentees/${selectedReport.student.id}/remarks/${remarkId}`, {
        method: 'DELETE',
      })
      setRemarkMsg({ type: 'ok', text: 'Mentoring session remark removed.' })
      await openStudentReport(selectedReport.student.id)
    } catch (err) {
      setRemarkMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete remark.' })
    }
  }

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedReport) return
    setActMsg('')
    try {
      await apiRequest(`/api/faculty/my-mentees/${selectedReport.student.id}/activities`, {
        method: 'POST',
        body: JSON.stringify({
          activity_name: actName,
          category: actCategory,
          role_or_achievement: actRole,
          event_date: actDate || undefined,
        }),
      })
      setActName('')
      setActRole('')
      setActDate('')
      setActMsg('Extracurricular activity recorded.')
      await openStudentReport(selectedReport.student.id)
    } catch (err) {
      setActMsg(err instanceof Error ? err.message : 'Failed to add activity')
    }
  }

  if (selectedReport) {
    const s = selectedReport.student
    const sum = selectedReport.overall_summary
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedReport(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to My Mentees</span>
          </button>
          <span className="text-xs font-mono text-slate-500">
            {s.department_code} · Semester {s.semester} · {s.email}
          </span>
        </div>

        {/* d) Overall Summary */}
        <div className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {s.full_name} ({s.usn})
              </h2>
              <p className="text-xs text-slate-500">Mentee Performance &amp; Activity Summary</p>
            </div>
            <span
              className={`px-2.5 py-1 text-xs font-semibold border rounded ${
                sum.alerts.length > 0
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              {sum.academic_status}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded">
              <div className="text-xs text-slate-500">Overall Attendance</div>
              <div className="mt-1 text-xl font-semibold text-blue-900">
                {sum.overall_attendance_percentage !== null ? `${sum.overall_attendance_percentage}%` : 'N/A'}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded">
              <div className="text-xs text-slate-500">Overall Marks</div>
              <div className="mt-1 text-xl font-semibold text-slate-900">
                {sum.overall_marks_percentage !== null ? `${sum.overall_marks_percentage}%` : 'N/A'}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded">
              <div className="text-xs text-slate-500">Enrolled Subjects</div>
              <div className="mt-1 text-xl font-semibold text-slate-900">{sum.total_subjects}</div>
            </div>
          </div>

          {sum.alerts.length > 0 && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800 space-y-1">
              {sum.alerts.map((a, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{a}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* a) Subject-wise Performance */}
        <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">Subject-wise Performance</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Subject</th>
                  <th className="px-4 py-2.5 font-medium">Assessment</th>
                  <th className="px-4 py-2.5 font-medium">Score</th>
                  <th className="px-4 py-2.5 font-medium">Percentage</th>
                  <th className="px-4 py-2.5 font-medium">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {selectedReport.subject_performance.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-5 text-center text-slate-500">
                      No published marks recorded yet.
                    </td>
                  </tr>
                ) : (
                  selectedReport.subject_performance.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        <span className="font-mono text-blue-900 mr-1.5">{m.course_code}</span>
                        {m.course_name}
                      </td>
                      <td className="px-4 py-2.5">{m.assessment_type}</td>
                      <td className="px-4 py-2.5 font-mono">{m.marks_obtained} / {m.maximum_marks}</td>
                      <td className="px-4 py-2.5 font-mono font-semibold">{m.percentage}%</td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-blue-900">{m.grade}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* b) Attendance Status */}
        <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">Subject-wise Attendance Status</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Subject</th>
                  <th className="px-4 py-2.5 font-medium">Attended / Total</th>
                  <th className="px-4 py-2.5 font-medium">Absent</th>
                  <th className="px-4 py-2.5 font-medium">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {selectedReport.attendance_breakdown.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-5 text-center text-slate-500">
                      No subject enrollments found.
                    </td>
                  </tr>
                ) : (
                  selectedReport.attendance_breakdown.map((a) => (
                    <tr key={a.course_id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        <span className="font-mono text-blue-900 mr-1.5">{a.course_code}</span>
                        {a.course_name}
                      </td>
                      <td className="px-4 py-2.5 font-mono">{a.attended_classes} / {a.total_classes}</td>
                      <td className="px-4 py-2.5 font-mono">{a.absent_classes}</td>
                      <td className="px-4 py-2.5 w-48">
                        {a.percentage !== null ? (
                          <div className="space-y-1">
                            <span className={`font-mono font-semibold ${a.below_75 ? 'text-red-700' : 'text-emerald-700'}`}>
                              {a.percentage}%
                            </span>
                            <div className="w-full h-2 bg-slate-100 rounded overflow-hidden">
                              <div
                                className={`h-full ${a.below_75 ? 'bg-red-600' : 'bg-emerald-600'}`}
                                style={{ width: `${Math.min(100, a.percentage)}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Not marked</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mentoring Session Remarks */}
        <div className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">Mentoring Session Remarks</h3>
          </div>

          <form onSubmit={handleAddRemark} className="space-y-3 bg-slate-50/70 border border-slate-200 rounded-md p-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">Session Date</label>
                <input
                  type="date"
                  required
                  value={remarkDate}
                  onChange={(e) => setRemarkDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-600 mb-1">Session Topic (optional)</label>
                <input
                  type="text"
                  value={remarkTopic}
                  onChange={(e) => setRemarkTopic(e.target.value)}
                  placeholder="e.g., Attendance Review, IA-1 Performance, Career Guidance"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-600 mb-1">Mentor Remarks</label>
              <textarea
                required
                rows={3}
                value={remarkText}
                onChange={(e) => setRemarkText(e.target.value)}
                placeholder="Write key observations, feedback, and discussion summary from this mentoring session..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-600 mb-1">Action Items (optional)</label>
                <input
                  type="text"
                  value={remarkActions}
                  onChange={(e) => setRemarkActions(e.target.value)}
                  placeholder="e.g., Attend extra DBMS lab, submit lab record by Friday"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">Next Follow-Up (optional)</label>
                <input
                  type="date"
                  value={remarkFollowUp}
                  onChange={(e) => setRemarkFollowUp(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {remarkMsg ? (
                <span className={`text-xs font-medium ${remarkMsg.type === 'ok' ? 'text-emerald-800' : 'text-rose-700'}`}>
                  {remarkMsg.text}
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">Student will be notified when a remark is saved.</span>
              )}
              <button
                type="submit"
                disabled={remarkSaving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md font-medium disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{remarkSaving ? 'Saving...' : 'Save Session Remark'}</span>
              </button>
            </div>
          </form>

          {(!selectedReport.mentoring_remarks || selectedReport.mentoring_remarks.length === 0) ? (
            <div className="text-xs text-slate-500">No mentoring session remarks recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {selectedReport.mentoring_remarks.map((r) => (
                <div key={r.id} className="p-3.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        {r.session_date}
                      </span>
                      {r.topic && <span className="font-semibold text-slate-900">{r.topic}</span>}
                      {r.mentor_name && <span className="text-[11px] text-slate-500">by {r.mentor_name}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRemark(r.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                      title="Delete remark"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                  <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{r.remarks}</p>
                  {(r.action_items || r.follow_up_date) && (
                    <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-600">
                      {r.action_items && (
                        <span>
                          <strong className="text-slate-700">Action Items:</strong> {r.action_items}
                        </span>
                      )}
                      {r.follow_up_date && (
                        <span>
                          <strong className="text-slate-700">Follow-up:</strong>{' '}
                          <span className="font-mono">{r.follow_up_date}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* c) Extracurricular Activities */}
        <div className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">Extracurricular Activities &amp; Achievements</h3>
          </div>

          {selectedReport.extracurricular_activities.length === 0 ? (
            <div className="text-xs text-slate-500">No extracurricular activities recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded">
              {selectedReport.extracurricular_activities.map((act) => (
                <div key={act.id} className="p-3 text-xs flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 bg-blue-50 text-blue-900 border border-blue-200 rounded mr-2">
                      {act.category}
                    </span>
                    <span className="font-semibold text-slate-900">{act.activity_name}</span>
                    <span className="text-slate-600"> — {act.role_or_achievement}</span>
                  </div>
                  {act.event_date && <span className="font-mono text-slate-500">{act.event_date}</span>}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddActivity} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 text-xs">
            <input
              required
              value={actName}
              onChange={(e) => setActName(e.target.value)}
              placeholder="Activity / Club / Event name"
              className="sm:col-span-2 px-3 py-1.5 border border-slate-300 rounded-md"
            />
            <select
              value={actCategory}
              onChange={(e) => setActCategory(e.target.value as 'Club' | 'Sports' | 'Event' | 'Achievement')}
              className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="Club">Club</option>
              <option value="Sports">Sports</option>
              <option value="Event">Event</option>
              <option value="Achievement">Achievement</option>
            </select>
            <input
              required
              value={actRole}
              onChange={(e) => setActRole(e.target.value)}
              placeholder="Role / Achievement"
              className="px-3 py-1.5 border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Activity</span>
            </button>
          </form>
          {actMsg && <div className="text-xs text-emerald-800">{actMsg}</div>}
        </div>
      </div>
    )
  }

  const filtered = mentees.filter((m) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return m.full_name.toLowerCase().includes(q) || m.usn.toLowerCase().includes(q)
  })

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-900" />
          <h2 className="text-sm font-semibold text-slate-900">My Assigned Mentees ({mentees.length})</h2>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mentee by name or USN..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">USN</th>
                <th className="px-4 py-2.5 font-medium">Student Name</th>
                <th className="px-4 py-2.5 font-medium">Sem</th>
                <th className="px-4 py-2.5 font-medium">Attendance</th>
                <th className="px-4 py-2.5 font-medium">Marks Avg</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Loading mentees...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No mentees have been assigned to you yet.
                  </td>
                </tr>
              ) : (
                filtered.map((m) => (
                  <tr
                    key={m.id}
                    onClick={() => openStudentReport(m.id)}
                    className="cursor-pointer hover:bg-blue-50/40"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-blue-900">{m.usn}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{m.full_name}</td>
                    <td className="px-4 py-3">Sem {m.semester}</td>
                    <td className="px-4 py-3 font-mono">
                      {m.attendance_percentage !== null ? `${m.attendance_percentage}%` : 'N/A'}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {m.overall_marks_percentage !== null ? `${m.overall_marks_percentage}%` : 'N/A'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                          m.alerts.length > 0
                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {m.status_label}
                      </span>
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
