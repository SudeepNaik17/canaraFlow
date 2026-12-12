import React, { useEffect, useState } from 'react'
import { Award, BarChart3, CalendarCheck } from 'lucide-react'
import { apiRequest } from '../services/api'
import type { StudentAcademicProfile } from '../types'

const STATUS_BADGE: Record<string, string> = {
  'Good Standing': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Needs Improvement': 'bg-amber-50 text-amber-800 border-amber-200',
  'Attendance Shortage': 'bg-amber-50 text-amber-900 border-amber-300',
  'At Risk': 'bg-red-50 text-red-800 border-red-200',
}

export function StudentAcademicPerformancePanel() {
  const [profile, setProfile] = useState<StudentAcademicProfile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest<StudentAcademicProfile>('/api/student/academic-performance')
      .then(setProfile)
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <div className="p-6 text-xs text-slate-500">Loading academic performance records...</div>
  }
  if (!profile) {
    return <div className="p-6 text-xs text-red-700">Could not load academic performance.</div>
  }

  const badgeCls = STATUS_BADGE[profile.academic_status] || 'bg-slate-100 text-slate-800 border-slate-200'

  return (
    <div className="space-y-6">
      {/* Academic Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Current Semester</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">Sem {profile.current_semester}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Overall Performance</div>
          <div className="mt-1.5 text-2xl font-semibold text-blue-900">
            {profile.overall_performance !== null ? `${profile.overall_performance}%` : 'Pending'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Attendance</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">
            {profile.attendance_percentage !== null ? `${profile.attendance_percentage}%` : 'N/A'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total Subjects</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">{profile.total_subjects}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Academic Status</div>
          <div className="mt-2">
            <span className={`inline-block px-2.5 py-1 text-xs font-semibold border rounded ${badgeCls}`}>
              {profile.academic_status}
            </span>
          </div>
        </div>
      </div>

      {/* Subject-wise Performance Table */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-900" />
            <h2 className="text-sm font-semibold text-slate-900">Subject-wise Published Marks</h2>
          </div>
          <span className="text-[11px] text-slate-500">Only HOD-published results are displayed</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Subject</th>
                <th className="px-4 py-2.5 font-medium">Sem</th>
                <th className="px-4 py-2.5 font-medium">Assessment</th>
                <th className="px-4 py-2.5 font-medium">Marks Obtained</th>
                <th className="px-4 py-2.5 font-medium">Maximum Marks</th>
                <th className="px-4 py-2.5 font-medium">Percentage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {profile.marks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No published marks available yet.
                  </td>
                </tr>
              ) : (
                profile.marks.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <span className="font-mono text-blue-900 mr-1.5">{m.course_code}</span>
                      {m.course_name}
                    </td>
                    <td className="px-4 py-3">Sem {m.semester}</td>
                    <td className="px-4 py-3">{m.assessment_type}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{m.marks_obtained}</td>
                    <td className="px-4 py-3 font-mono">{m.maximum_marks}</td>
                    <td className="px-4 py-3 font-semibold text-blue-900">{m.percentage}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Performance Chart + Semester History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">Subject Performance Breakdown</h3>
          </div>
          {profile.marks.length === 0 ? (
            <div className="text-xs text-slate-500">Publish marks to view performance chart.</div>
          ) : (
            <div className="space-y-3">
              {profile.marks.map((m) => (
                <div key={m.id} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-medium text-slate-800">
                      {m.course_code} · {m.assessment_type}
                    </span>
                    <span className="font-mono font-semibold text-slate-900">{m.percentage}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded overflow-hidden">
                    <div
                      className={`h-full ${m.percentage >= 60 ? 'bg-blue-900' : m.percentage >= 45 ? 'bg-amber-600' : 'bg-red-700'}`}
                      style={{ width: `${Math.min(100, m.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Attendance Breakdown */}
        <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">Course Attendance</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Course</th>
                  <th className="px-4 py-2.5 font-medium">Attended / Total</th>
                  <th className="px-4 py-2.5 font-medium">Percentage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {profile.attendance.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-5 text-center text-slate-500">
                      No attendance records available.
                    </td>
                  </tr>
                ) : (
                  profile.attendance.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        <span className="font-mono text-blue-900 mr-1.5">{a.course_code}</span>
                        {a.course_name}
                      </td>
                      <td className="px-4 py-2.5 font-mono">
                        {a.attended_classes} / {a.total_classes}
                      </td>
                      <td className={`px-4 py-2.5 font-semibold ${a.percentage < profile.thresholds.attendance_threshold ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {a.percentage}%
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
  )
}
