import React, { useCallback, useEffect, useState } from 'react'
import { Award, CalendarCheck, Check, Save } from 'lucide-react'
import { apiRequest } from '../services/api'
import type { CourseOption } from '../types'

interface AttendanceStudentRow {
  student_user_id: number
  student_name: string
  usn: string
  department_code: string
  semester: number
  status_for_date: 'Present' | 'Absent' | 'On Duty' | null
  total_classes: number
  attended_classes: number
  absent_classes: number
  on_duty_classes: number
  attendance_percentage: number | null
}

interface AttendanceResponse {
  course: CourseOption
  attendance_date: string
  already_marked_for_date: boolean
  recorded_dates: string[]
  statistics: {
    enrolled_students: number
    total_sessions: number
    average_attendance_pct: number | null
    below_75_count: number
  }
  students: AttendanceStudentRow[]
}

interface MarksStudentRow {
  student_user_id: number
  student_name: string
  usn: string
  marks_obtained: number | null
  maximum_marks: number | null
  percentage: number | null
  updated_at: string | null
}

interface MarksResponse {
  course: CourseOption
  assessment_type: string
  academic_year: string
  maximum_marks: number
  statistics: {
    enrolled_students: number
    graded_count: number
    average_pct: number | null
    highest_pct: number | null
    lowest_pct: number | null
  }
  students: MarksStudentRow[]
}

const ASSESSMENT_TYPES = [
  'Internal Assessment 1',
  'Internal Assessment 2',
  'Internal Assessment 3',
  'Assignment',
  'Practical/Lab',
  'Other',
]

export function FacultyAcademicManagementPanel() {
  const [subTab, setSubTab] = useState<'attendance' | 'marks'>('attendance')
  const [courses, setCourses] = useState<CourseOption[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0)
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Attendance state
  const [attDate, setAttDate] = useState<string>(new Date().toISOString().slice(0, 10))
  const [attData, setAttData] = useState<AttendanceResponse | null>(null)
  const [attDraft, setAttDraft] = useState<Record<number, 'Present' | 'Absent' | 'On Duty'>>({})
  const [savingAtt, setSavingAtt] = useState(false)

  // Marks state
  const [assessmentType, setAssessmentType] = useState<string>(ASSESSMENT_TYPES[0])
  const [maxMarks, setMaxMarks] = useState<number>(50)
  const [marksData, setMarksData] = useState<MarksResponse | null>(null)
  const [marksDraft, setMarksDraft] = useState<Record<number, string>>({})
  const [savingMarks, setSavingMarks] = useState(false)

  useEffect(() => {
    apiRequest<CourseOption[]>('/api/faculty/assigned-courses').then((rows) => {
      setCourses(rows)
      if (rows.length > 0) setSelectedCourseId(rows[0].id)
    })
  }, [])

  const loadAttendance = useCallback(async () => {
    if (!selectedCourseId) return
    const res = await apiRequest<AttendanceResponse>(
      `/api/faculty/courses/${selectedCourseId}/attendance?attendance_date=${attDate}`,
    )
    setAttData(res)
    const initial: Record<number, 'Present' | 'Absent' | 'On Duty'> = {}
    for (const s of res.students) {
      initial[s.student_user_id] = s.status_for_date || 'Present'
    }
    setAttDraft(initial)
  }, [selectedCourseId, attDate])

  const loadMarks = useCallback(async () => {
    if (!selectedCourseId) return
    const res = await apiRequest<MarksResponse>(
      `/api/faculty/courses/${selectedCourseId}/marks?assessment_type=${encodeURIComponent(assessmentType)}`,
    )
    setMarksData(res)
    setMaxMarks(res.maximum_marks || 50)
    const initial: Record<number, string> = {}
    for (const s of res.students) {
      initial[s.student_user_id] = s.marks_obtained !== null ? String(s.marks_obtained) : ''
    }
    setMarksDraft(initial)
  }, [selectedCourseId, assessmentType])

  useEffect(() => {
    if (subTab === 'attendance') loadAttendance()
    else loadMarks()
  }, [subTab, loadAttendance, loadMarks])

  const handleSaveAttendance = async () => {
    if (!attData) return
    setBanner(null)
    setSavingAtt(true)
    try {
      const records = attData.students.map((s) => ({
        student_user_id: s.student_user_id,
        status: attDraft[s.student_user_id] || 'Present',
      }))
      const updated = await apiRequest<AttendanceResponse>(
        `/api/faculty/courses/${selectedCourseId}/attendance`,
        {
          method: 'POST',
          body: JSON.stringify({ attendance_date: attDate, records }),
        },
      )
      setAttData(updated)
      setBanner({
        type: 'ok',
        text: `Attendance saved for ${updated.course.code} on ${updated.attendance_date} (${records.length} student(s)).`,
      })
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save attendance' })
    } finally {
      setSavingAtt(false)
    }
  }

  const handleSaveMarks = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!marksData) return
    setBanner(null)
    const records = marksData.students
      .filter((s) => (marksDraft[s.student_user_id] ?? '').trim() !== '')
      .map((s) => ({
        student_user_id: s.student_user_id,
        marks_obtained: Number(marksDraft[s.student_user_id]),
      }))

    if (records.length === 0) {
      setBanner({ type: 'err', text: 'Enter marks for at least one student before saving.' })
      return
    }
    for (const r of records) {
      if (Number.isNaN(r.marks_obtained) || r.marks_obtained < 0 || r.marks_obtained > maxMarks) {
        setBanner({ type: 'err', text: `All marks must be between 0 and ${maxMarks}.` })
        return
      }
    }

    setSavingMarks(true)
    try {
      const updated = await apiRequest<MarksResponse>(
        `/api/faculty/courses/${selectedCourseId}/marks`,
        {
          method: 'POST',
          body: JSON.stringify({
            academic_year: '2026-2027',
            assessment_type: assessmentType,
            maximum_marks: Number(maxMarks),
            records,
          }),
        },
      )
      setMarksData(updated)
      setBanner({
        type: 'ok',
        text: `Saved ${assessmentType} marks for ${updated.course.code} (${records.length} student(s)).`,
      })
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save marks' })
    } finally {
      setSavingMarks(false)
    }
  }

  if (courses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-6 text-xs text-slate-600">
        No courses are currently assigned to your faculty account.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation & Course Selector */}
      <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setSubTab('attendance')
              setBanner(null)
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border ${
              subTab === 'attendance'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <CalendarCheck className="w-4 h-4" />
            <span>Manage Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('marks')
              setBanner(null)
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border ${
              subTab === 'marks'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Manage Marks</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="font-medium text-slate-700">Assigned Course:</label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            className="px-3 py-1.5 border border-slate-300 rounded-md bg-white font-medium"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name} (Sem {c.semester})
              </option>
            ))}
          </select>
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

      {/* A. Manage Attendance */}
      {subTab === 'attendance' && attData && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Enrolled Students</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900">{attData.statistics.enrolled_students}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Classes Conducted</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900">{attData.statistics.total_sessions}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Course Avg Attendance</div>
              <div className="mt-1 text-2xl font-semibold text-blue-900">
                {attData.statistics.average_attendance_pct !== null ? `${attData.statistics.average_attendance_pct}%` : 'N/A'}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Students Below 75%</div>
              <div className="mt-1 text-2xl font-semibold text-amber-700">{attData.statistics.below_75_count}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="font-semibold text-slate-800">Attendance Date:</label>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-md"
                />
                {attData.already_marked_for_date && (
                  <span className="px-2 py-0.5 bg-blue-50 text-blue-900 border border-blue-200 rounded">
                    Editing Saved Record
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={savingAtt || attData.students.length === 0}
                onClick={handleSaveAttendance}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingAtt ? 'Saving...' : attData.already_marked_for_date ? 'Update Attendance' : 'Save Attendance'}</span>
              </button>
            </div>

            {attData.recorded_dates.length > 0 && (
              <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-slate-500 font-medium">Recorded Dates:</span>
                {attData.recorded_dates.slice(0, 8).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setAttDate(d)}
                    className={`px-2 py-0.5 rounded border font-mono ${
                      attDate === d ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">USN</th>
                    <th className="px-4 py-2.5 font-medium">Student Name</th>
                    <th className="px-4 py-2.5 font-medium">Cumulative Attendance</th>
                    <th className="px-4 py-2.5 font-medium">Mark Status ({attDate})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {attData.students.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        No students enrolled in this course.
                      </td>
                    </tr>
                  ) : (
                    attData.students.map((s) => {
                      const currentStatus = attDraft[s.student_user_id] || 'Present'
                      return (
                        <tr key={s.student_user_id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-semibold text-blue-900">{s.usn}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{s.student_name}</td>
                          <td className="px-4 py-3 font-mono">
                            {s.attendance_percentage !== null
                              ? `${s.attended_classes}/${s.total_classes} (${s.attendance_percentage}%)`
                              : 'Not marked yet'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="inline-flex gap-1.5">
                              {(['Present', 'Absent', 'On Duty'] as const).map((opt) => {
                                const active = currentStatus === opt
                                const activeCls =
                                  opt === 'Present'
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : opt === 'Absent'
                                      ? 'bg-red-700 text-white border-red-700'
                                      : 'bg-blue-900 text-white border-blue-900'
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      setAttDraft((prev) => ({ ...prev, [s.student_user_id]: opt }))
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-medium ${
                                      active ? activeCls : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                    }`}
                                  >
                                    {active && <Check className="w-3 h-3" />}
                                    <span>{opt}</span>
                                  </button>
                                )
                              })}
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* B. Manage Marks */}
      {subTab === 'marks' && marksData && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Enrolled Students</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900">{marksData.statistics.enrolled_students}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Graded Students</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900">{marksData.statistics.graded_count}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Class Average</div>
              <div className="mt-1 text-2xl font-semibold text-blue-900">
                {marksData.statistics.average_pct !== null ? `${marksData.statistics.average_pct}%` : 'N/A'}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
              <div className="text-xs text-slate-500">Highest / Lowest</div>
              <div className="mt-1 text-lg font-semibold text-slate-900">
                {marksData.statistics.highest_pct !== null
                  ? `${marksData.statistics.highest_pct}% / ${marksData.statistics.lowest_pct}%`
                  : 'N/A'}
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveMarks} className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 mr-2">Assessment:</label>
                  <select
                    value={assessmentType}
                    onChange={(e) => setAssessmentType(e.target.value)}
                    className="px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    {ASSESSMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 mr-2">Max Marks:</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={maxMarks}
                    onChange={(e) => setMaxMarks(Number(e.target.value))}
                    className="w-24 px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingMarks || marksData.students.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingMarks ? 'Saving...' : 'Save / Update Marks'}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">USN</th>
                    <th className="px-4 py-2.5 font-medium">Student Name</th>
                    <th className="px-4 py-2.5 font-medium">Marks Obtained</th>
                    <th className="px-4 py-2.5 font-medium">Max Marks</th>
                    <th className="px-4 py-2.5 font-medium">Percentage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {marksData.students.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        No students enrolled in this course.
                      </td>
                    </tr>
                  ) : (
                    marksData.students.map((s) => {
                      const raw = marksDraft[s.student_user_id] ?? ''
                      const num = raw.trim() !== '' ? Number(raw) : null
                      const pct = num !== null && maxMarks > 0 && !Number.isNaN(num) ? ((num / maxMarks) * 100).toFixed(1) : null
                      return (
                        <tr key={s.student_user_id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-semibold text-blue-900">{s.usn}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">{s.student_name}</td>
                          <td className="px-4 py-3">
                            <input
                              type="number"
                              step="0.5"
                              min={0}
                              max={maxMarks}
                              value={raw}
                              onChange={(e) =>
                                setMarksDraft((prev) => ({ ...prev, [s.student_user_id]: e.target.value }))
                              }
                              placeholder="Enter marks"
                              className="w-28 px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                            />
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">{maxMarks}</td>
                          <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                            {pct !== null ? `${pct}%` : '-'}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
