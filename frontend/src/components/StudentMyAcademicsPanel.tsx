import React, { useEffect, useState } from 'react'
import { AlertTriangle, Award, CalendarCheck } from 'lucide-react'
import { apiRequest } from '../services/api'

interface MyAcademicsResponse {
  student: {
    id: number
    full_name: string
    usn: string
    department_code: string
    semester: number
  }
  summary: {
    total_enrolled_courses: number
    overall_attendance_pct: number | null
    courses_below_75: number
    total_marks_obtained: number
    total_maximum_marks: number
    overall_marks_pct: number | null
  }
  attendance: {
    course_id: number
    course_code: string
    course_name: string
    semester: number
    total_classes: number
    attended_classes: number
    present_classes: number
    on_duty_classes: number
    absent_classes: number
    percentage: number | null
    below_75_warning: boolean
  }[]
  marks: {
    id: number
    course_id: number
    course_code: string
    course_name: string
    semester: number
    assessment_type: string
    marks_obtained: number
    maximum_marks: number
    percentage: number
    updated_at: string
  }[]
}

export function StudentMyAcademicsPanel() {
  const [data, setData] = useState<MyAcademicsResponse | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest<MyAcademicsResponse>('/api/student/my-academics')
      .then(setData)
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <div className="p-6 text-xs text-slate-500">Loading your academic attendance and marks...</div>
  }
  if (!data) {
    return <div className="p-6 text-xs text-red-700">Could not load academic records.</div>
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Enrolled Courses</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">{data.summary.total_enrolled_courses}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Overall Attendance</div>
          <div className="mt-1.5 text-2xl font-semibold text-blue-900">
            {data.summary.overall_attendance_pct !== null ? `${data.summary.overall_attendance_pct}%` : 'N/A'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Below 75% Courses</div>
          <div className={`mt-1.5 text-2xl font-semibold ${data.summary.courses_below_75 > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {data.summary.courses_below_75}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Overall Marks</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">
            {data.summary.overall_marks_pct !== null
              ? `${data.summary.overall_marks_pct}% (${data.summary.total_marks_obtained}/${data.summary.total_maximum_marks})`
              : 'N/A'}
          </div>
        </div>
      </div>

      {/* A. My Attendance */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-blue-900" />
            <h2 className="text-sm font-semibold text-slate-900">My Attendance (Course-Wise)</h2>
          </div>
          <span className="text-[11px] text-slate-500">Read-only · Minimum 75% required</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Course</th>
                <th className="px-4 py-2.5 font-medium">Conducted</th>
                <th className="px-4 py-2.5 font-medium">Attended (P + OD)</th>
                <th className="px-4 py-2.5 font-medium">Absent</th>
                <th className="px-4 py-2.5 font-medium">Progress</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.attendance.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No enrolled courses found.
                  </td>
                </tr>
              ) : (
                data.attendance.map((a) => (
                  <tr key={a.course_id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <span className="font-mono text-blue-900 mr-1.5">{a.course_code}</span>
                      {a.course_name}
                    </td>
                    <td className="px-4 py-3 font-mono">{a.total_classes}</td>
                    <td className="px-4 py-3 font-mono">
                      {a.attended_classes} ({a.present_classes}P + {a.on_duty_classes}OD)
                    </td>
                    <td className="px-4 py-3 font-mono">{a.absent_classes}</td>
                    <td className="px-4 py-3 w-48">
                      {a.percentage !== null ? (
                        <div className="space-y-1">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span>{a.percentage}%</span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded overflow-hidden">
                            <div
                              className={`h-full ${a.below_75_warning ? 'bg-red-600' : 'bg-emerald-600'}`}
                              style={{ width: `${Math.min(100, a.percentage)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Not conducted yet</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {a.percentage === null ? (
                        <span className="text-slate-400">-</span>
                      ) : a.below_75_warning ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 text-red-800 border border-red-200 rounded text-[11px] font-medium">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Below 75% Warning</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[11px] font-medium">
                          Eligible
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* B. My Marks */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-900" />
            <h2 className="text-sm font-semibold text-slate-900">My Marks (Assessment-Wise)</h2>
          </div>
          {data.summary.overall_marks_pct !== null && (
            <span className="text-xs font-mono font-semibold text-blue-900">
              Total: {data.summary.total_marks_obtained} / {data.summary.total_maximum_marks} ({data.summary.overall_marks_pct}%)
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Course</th>
                <th className="px-4 py-2.5 font-medium">Assessment</th>
                <th className="px-4 py-2.5 font-medium">Marks Obtained</th>
                <th className="px-4 py-2.5 font-medium">Maximum Marks</th>
                <th className="px-4 py-2.5 font-medium">Percentage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.marks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No marks recorded yet for your enrolled courses.
                  </td>
                </tr>
              ) : (
                data.marks.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <span className="font-mono text-blue-900 mr-1.5">{m.course_code}</span>
                      {m.course_name}
                    </td>
                    <td className="px-4 py-3">{m.assessment_type}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{m.marks_obtained}</td>
                    <td className="px-4 py-3 font-mono">{m.maximum_marks}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-blue-900">{m.percentage}%</td>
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
