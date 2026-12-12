import React, { useCallback, useEffect, useState } from 'react'
import { CheckSquare, RefreshCw, UserCheck, Users } from 'lucide-react'
import { apiRequest } from '../services/api'

interface MentorInfo {
  id: number
  full_name: string
  faculty_id: string
  email: string
  designation?: string | null
  mentee_count: number
}

interface StudentMentorRow {
  id: number
  full_name: string
  usn: string
  email: string
  department_code: string
  semester: number
  mentor_id: number | null
  mentor_name: string | null
}

interface MentorsOverviewResponse {
  department_code: string
  faculty_mentors: MentorInfo[]
  unassigned_students: StudentMentorRow[]
  assigned_students: StudentMentorRow[]
  mentor_groups: {
    mentor: MentorInfo
    mentees: StudentMentorRow[]
  }[]
}

export function HodMentorAllocationPanel() {
  const [data, setData] = useState<MentorsOverviewResponse | null>(null)
  const [selectedMentorId, setSelectedMentorId] = useState<number>(0)
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([])
  const [reassignTarget, setReassignTarget] = useState<Record<number, number>>({})
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const loadOverview = useCallback(async () => {
    const res = await apiRequest<MentorsOverviewResponse>('/api/hod/mentors-overview')
    setData(res)
    if (res.faculty_mentors.length > 0 && !selectedMentorId) {
      setSelectedMentorId(res.faculty_mentors[0].id)
    }
    const initReassign: Record<number, number> = {}
    for (const s of res.assigned_students) {
      if (s.mentor_id) initReassign[s.id] = s.mentor_id
    }
    setReassignTarget(initReassign)
  }, [selectedMentorId])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  const toggleStudent = (id: number) => {
    setSelectedStudentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const selectUpTo15 = () => {
    if (!data) return
    setSelectedStudentIds(data.unassigned_students.slice(0, 15).map((s) => s.id))
  }

  const handleAllocateBatch = async () => {
    if (!selectedMentorId || selectedStudentIds.length === 0) return
    setBanner(null)
    setBusy(true)
    try {
      const res = await apiRequest<{ mentor_name: string; assigned_count: number }>('/api/hod/mentor-allocate', {
        method: 'POST',
        body: JSON.stringify({
          mentor_user_id: selectedMentorId,
          student_user_ids: selectedStudentIds,
        }),
      })
      setBanner({
        type: 'ok',
        text: `Assigned ${res.assigned_count} student(s) to mentor ${res.mentor_name}.`,
      })
      setSelectedStudentIds([])
      await loadOverview()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Allocation failed' })
    } finally {
      setBusy(false)
    }
  }

  const handleReassign = async (studentId: number) => {
    const targetMentorId = reassignTarget[studentId]
    if (!targetMentorId) return
    setBanner(null)
    setBusy(true)
    try {
      const res = await apiRequest<{ mentor_name: string }>('/api/hod/mentor-allocate', {
        method: 'POST',
        body: JSON.stringify({
          mentor_user_id: targetMentorId,
          student_user_ids: [studentId],
        }),
      })
      setBanner({ type: 'ok', text: `Student reassigned to mentor ${res.mentor_name}.` })
      await loadOverview()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Reassignment failed' })
    } finally {
      setBusy(false)
    }
  }

  if (!data) {
    return <div className="p-6 text-xs text-slate-500">Loading mentor allocation overview...</div>
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Faculty Mentors ({data.department_code})</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900">{data.faculty_mentors.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Unassigned Students</div>
          <div className="mt-1.5 text-2xl font-semibold text-amber-700">{data.unassigned_students.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-md p-4 shadow-sm">
          <div className="text-xs text-slate-500">Assigned Students</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700">{data.assigned_students.length}</div>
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

      {/* Assign Group of Students to Faculty Mentor */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Unassigned Students — Batch Mentor Allocation</h2>
            <p className="text-xs text-slate-500">
              Select a group of students (10–15 recommended per mentor) and assign one faculty member.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={selectedMentorId}
              onChange={(e) => setSelectedMentorId(Number(e.target.value))}
              className="px-3 py-1.5 border border-slate-300 rounded-md bg-white font-medium"
            >
              {data.faculty_mentors.length === 0 ? (
                <option value={0}>No faculty in {data.department_code}</option>
              ) : (
                data.faculty_mentors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({m.mentee_count} mentees)
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={selectUpTo15}
              disabled={data.unassigned_students.length === 0}
              className="px-3 py-1.5 border border-slate-300 bg-slate-50 hover:bg-slate-100 rounded-md"
            >
              Select Up to 15
            </button>
            <button
              type="button"
              disabled={busy || !selectedMentorId || selectedStudentIds.length === 0}
              onClick={handleAllocateBatch}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md font-medium"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Assign Selected ({selectedStudentIds.length})</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 w-10">Pick</th>
                <th className="px-4 py-2.5 font-medium">USN</th>
                <th className="px-4 py-2.5 font-medium">Student Name</th>
                <th className="px-4 py-2.5 font-medium">Semester</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.unassigned_students.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-5 text-center text-emerald-700 font-medium">
                    All students in {data.department_code} have an assigned mentor.
                  </td>
                </tr>
              ) : (
                data.unassigned_students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedStudentIds.includes(s.id)}
                        onChange={() => toggleStudent(s.id)}
                      />
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-blue-900">{s.usn}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{s.full_name}</td>
                    <td className="px-4 py-2.5">Sem {s.semester}</td>
                    <td className="px-4 py-2.5 text-slate-600">{s.email}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assigned Students & Reassignment */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-blue-900" />
          <h2 className="text-sm font-semibold text-slate-900">
            Assigned Students ({data.assigned_students.length}) — Edit / Reassign Mentor
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">USN</th>
                <th className="px-4 py-2.5 font-medium">Student Name</th>
                <th className="px-4 py-2.5 font-medium">Sem</th>
                <th className="px-4 py-2.5 font-medium">Current Mentor</th>
                <th className="px-4 py-2.5 font-medium">Reassign Mentor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.assigned_students.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-5 text-center text-slate-500">
                    No students assigned to mentors yet.
                  </td>
                </tr>
              ) : (
                data.assigned_students.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-blue-900">{s.usn}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{s.full_name}</td>
                    <td className="px-4 py-2.5">Sem {s.semester}</td>
                    <td className="px-4 py-2.5 font-medium text-emerald-800">{s.mentor_name}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <select
                          value={reassignTarget[s.id] || s.mentor_id || ''}
                          onChange={(e) =>
                            setReassignTarget((prev) => ({ ...prev, [s.id]: Number(e.target.value) }))
                          }
                          className="px-2.5 py-1 border border-slate-300 rounded bg-white"
                        >
                          {data.faculty_mentors.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.full_name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy || reassignTarget[s.id] === s.mentor_id}
                          onClick={() => handleReassign(s.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-900 hover:bg-blue-800 disabled:opacity-40 text-white rounded"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Reassign</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mentor-Mentee Groups */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-900" />
          <h2 className="text-sm font-semibold text-slate-900">Mentor-Mentee Groups</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.mentor_groups.map((grp) => (
            <div key={grp.mentor.id} className="bg-white border border-slate-200 rounded-md p-4 shadow-sm space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div>
                  <div className="font-semibold text-slate-900 text-sm">{grp.mentor.full_name}</div>
                  <div className="text-slate-500 font-mono text-[11px]">
                    {grp.mentor.faculty_id} · {grp.mentor.designation || 'Faculty'}
                  </div>
                </div>
                <span className="px-2.5 py-1 bg-blue-50 text-blue-900 border border-blue-200 rounded font-medium">
                  {grp.mentees.length} Mentee(s)
                </span>
              </div>
              {grp.mentees.length === 0 ? (
                <div className="text-slate-400">No mentees assigned yet.</div>
              ) : (
                <ul className="space-y-1 max-h-40 overflow-y-auto">
                  {grp.mentees.map((m) => (
                    <li key={m.id} className="flex justify-between text-slate-700">
                      <span>{m.full_name}</span>
                      <span className="font-mono text-slate-500">{m.usn}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
