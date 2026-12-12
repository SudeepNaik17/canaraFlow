import React, { useCallback, useEffect, useState } from 'react'
import { BookOpen, CheckSquare, Plus, Trash2, Users } from 'lucide-react'
import { apiRequest } from '../services/api'

interface FacultySummary {
  id: number
  full_name: string
  faculty_id: string
  email: string
  designation?: string | null
  course_count: number
}

interface CourseItem {
  id: number
  code: string
  name: string
  semester: number
  credits: number
}

interface CourseAssignmentRow {
  id: number
  teacher_user_id: number
  teacher_name: string
  faculty_id: string
  course_id: number
  course_code: string
  course_name: string
  semester: number
  credits: number
  academic_year: string
}

interface CourseAllocationsResponse {
  department_code: string
  academic_year: string
  faculty_list: FacultySummary[]
  courses: CourseItem[]
  assignments: CourseAssignmentRow[]
}

export function HodCourseAllocationPanel() {
  const [data, setData] = useState<CourseAllocationsResponse | null>(null)
  const [academicYear, setAcademicYear] = useState('2026-2027')
  const [selectedFacultyId, setSelectedFacultyId] = useState<number>(0)
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([])
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const loadAllocations = useCallback(async () => {
    try {
      const res = await apiRequest<CourseAllocationsResponse>(
        `/api/hod/course-allocations?academic_year=${encodeURIComponent(academicYear)}`
      )
      setData(res)
      setSelectedFacultyId((prev) => {
        if (prev && res.faculty_list.some((f) => f.id === prev)) return prev
        return res.faculty_list[0]?.id || 0
      })
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load course allocations.' })
    }
  }, [academicYear])

  useEffect(() => {
    loadAllocations()
  }, [loadAllocations])

  const toggleCourse = (courseId: number) => {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    )
  }

  const handleAssign = async () => {
    if (!selectedFacultyId || selectedCourseIds.length === 0) return
    setBanner(null)
    setBusy(true)
    try {
      const res = await apiRequest<{
        faculty_name: string
        assigned_count: number
        assigned_courses: string[]
      }>('/api/hod/course-allocations', {
        method: 'POST',
        body: JSON.stringify({
          teacher_user_id: selectedFacultyId,
          course_ids: selectedCourseIds,
          academic_year: academicYear,
        }),
      })
      setBanner({
        type: 'ok',
        text:
          res.assigned_count > 0
            ? `Assigned ${res.assigned_courses.join(', ')} to ${res.faculty_name} for AY ${academicYear}.`
            : `Selected course(s) were already assigned to ${res.faculty_name}.`,
      })
      setSelectedCourseIds([])
      await loadAllocations()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Course assignment failed.' })
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (assignmentId: number, courseCode: string, teacherName: string) => {
    setBanner(null)
    setBusy(true)
    try {
      await apiRequest(`/api/hod/course-allocations/${assignmentId}`, { method: 'DELETE' })
      setBanner({ type: 'ok', text: `Unassigned ${courseCode} from ${teacherName}.` })
      await loadAllocations()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to remove course assignment.' })
    } finally {
      setBusy(false)
    }
  }

  if (!data) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-6 text-xs text-slate-500">
        Loading department course allocations...
      </div>
    )
  }

  const assignedForSelected = new Set(
    data.assignments.filter((a) => a.teacher_user_id === selectedFacultyId).map((a) => a.course_id)
  )

  return (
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

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Department Faculty</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">{data.faculty_list.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Available Courses ({data.department_code})</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">{data.courses.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Active Assignments (AY {academicYear})</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">{data.assignments.length}</div>
        </div>
      </div>

      {/* Assign Courses Form Card */}
      <div className="bg-white border border-slate-200 rounded-md p-5 shadow-sm space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-900" />
            <h2 className="text-sm font-semibold text-slate-900">
              Assign Courses to {data.department_code} Faculty
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-medium">Academic Year:</label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="2026-2027">2026-2027</option>
              <option value="2025-2026">2025-2026</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Select Faculty Member</label>
            <select
              value={selectedFacultyId}
              onChange={(e) => {
                setSelectedFacultyId(Number(e.target.value))
                setSelectedCourseIds([])
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              {data.faculty_list.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.full_name} ({f.faculty_id}) — {f.course_count} course(s)
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={busy || !selectedFacultyId || selectedCourseIds.length === 0}
              onClick={handleAssign}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {busy
                  ? 'Assigning...'
                  : `Assign ${selectedCourseIds.length || ''} Selected Course(s)`}
              </span>
            </button>
          </div>
        </div>

        {/* Courses Checkbox Grid */}
        <div className="pt-2 space-y-2">
          <div className="flex items-center gap-1.5 font-medium text-slate-700">
            <CheckSquare className="w-3.5 h-3.5" />
            <span>Select Courses to Assign</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {data.courses.map((c) => {
              const alreadyAssigned = assignedForSelected.has(c.id)
              const checked = selectedCourseIds.includes(c.id)
              return (
                <label
                  key={c.id}
                  className={`flex items-start gap-2.5 p-3 rounded-lg border transition-colors ${
                    alreadyAssigned
                      ? 'bg-emerald-50/60 border-emerald-200 cursor-not-allowed opacity-80'
                      : checked
                        ? 'bg-slate-100 border-slate-400 cursor-pointer'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={alreadyAssigned}
                    checked={alreadyAssigned || checked}
                    onChange={() => toggleCourse(c.id)}
                    className="mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {c.code} · {c.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Semester {c.semester} · {c.credits} credits
                      {alreadyAssigned ? ' · Already assigned' : ''}
                    </div>
                  </div>
                </label>
              )
            })}
          </div>
        </div>
      </div>

      {/* Current Assignments Table */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">
              Current Faculty Course Assignments ({data.assignments.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500">AY {academicYear}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Faculty</th>
                <th className="px-4 py-2.5 font-medium">Faculty ID</th>
                <th className="px-4 py-2.5 font-medium">Course</th>
                <th className="px-4 py-2.5 font-medium">Semester</th>
                <th className="px-4 py-2.5 font-medium">Credits</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.assignments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No courses assigned yet for AY {academicYear}.
                  </td>
                </tr>
              ) : (
                data.assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{a.teacher_name}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">{a.faculty_id}</td>
                    <td className="px-4 py-2.5 text-slate-800">
                      <span className="font-mono font-semibold text-blue-900">{a.course_code}</span> — {a.course_name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">Sem {a.semester}</td>
                    <td className="px-4 py-2.5 text-slate-600">{a.credits}</td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemove(a.id, a.course_code, a.teacher_name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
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
