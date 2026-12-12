import React, { useCallback, useEffect, useState } from 'react'
import { Search, Trash2, UserPlus, Users } from 'lucide-react'
import { apiRequest } from '../services/api'
import type { DepartmentCode, UserProfile } from '../types'

const DEPARTMENTS: DepartmentCode[] = ['CSE', 'AIML', 'IS', 'EC']

export function AdminUserManagementPanel() {
  const [users, setUsers] = useState<UserProfile[]>([])
  const [roleFilter, setRoleFilter] = useState('')
  const [search, setSearch] = useState('')
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  // Create form state
  const [role, setRole] = useState<'student' | 'faculty' | 'hod'>('student')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [dept, setDept] = useState<DepartmentCode>('CSE')
  const [usn, setUsn] = useState('')
  const [semester, setSemester] = useState(1)
  const [facultyId, setFacultyId] = useState('')
  const [designation, setDesignation] = useState('')

  const loadUsers = useCallback(async () => {
    const params = roleFilter ? `?role=${roleFilter}` : ''
    const rows = await apiRequest<UserProfile[]>(`/api/admin/users${params}`)
    setUsers(rows)
  }, [roleFilter])

  useEffect(() => {
    loadUsers()
  }, [loadUsers])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setBanner(null)
    setSubmitting(true)
    try {
      const created = await apiRequest<UserProfile>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          role,
          department_code: dept,
          usn: role === 'student' ? usn : undefined,
          semester: role === 'student' ? Number(semester) : undefined,
          faculty_id: role !== 'student' ? facultyId : undefined,
          designation: role !== 'student' && designation.trim() ? designation : undefined,
        }),
      })
      setBanner({
        type: 'ok',
        text: `Created ${created.role.toUpperCase()} login for ${created.full_name} (${created.email}). Temporary password change is enforced on first login.`,
      })
      setFullName('')
      setEmail('')
      setPassword('')
      setUsn('')
      setFacultyId('')
      setDesignation('')
      await loadUsers()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create user account' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (userId: number) => {
    setBanner(null)
    try {
      const res = await apiRequest<{ deleted_user: { full_name: string; email: string; role: string } }>(
        `/api/admin/users/${userId}`,
        { method: 'DELETE' },
      )
      setBanner({
        type: 'ok',
        text: `Deleted ${res.deleted_user.role.toUpperCase()} account: ${res.deleted_user.full_name} (${res.deleted_user.email}).`,
      })
      setConfirmDeleteId(null)
      await loadUsers()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete user' })
    }
  }

  const filtered = users.filter((u) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.usn || '').toLowerCase().includes(q) ||
      (u.faculty_id || '').toLowerCase().includes(q)
    )
  })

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

      {/* Create Individual Login Form */}
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-blue-900" />
          <h2 className="text-base font-semibold text-slate-900">Create Individual Login Credentials</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Portal Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'student' | 'faculty' | 'hod')}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              <option value="student">Student</option>
              <option value="faculty">Faculty</option>
              <option value="hod">HOD</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Rahul Kumar"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Institutional Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@college.edu"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Department</label>
            <select
              value={dept}
              onChange={(e) => setDept(e.target.value as DepartmentCode)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {role === 'student' ? (
            <>
              <div>
                <label className="block font-medium text-slate-700 mb-1">USN / Register Number</label>
                <input
                  required
                  value={usn}
                  onChange={(e) => setUsn(e.target.value)}
                  placeholder="e.g. 4CE23CS010"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Semester</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  required
                  value={semester}
                  onChange={(e) => setSemester(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Faculty / Employee ID</label>
                <input
                  required
                  value={facultyId}
                  onChange={(e) => setFacultyId(e.target.value)}
                  placeholder={role === 'hod' ? 'e.g. HOD-CSE-02' : 'e.g. FAC-CSE-109'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Designation (Optional)</label>
                <input
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder={role === 'hod' ? 'Head of Department' : 'Assistant Professor'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </>
          )}

          <div>
            <label className="block font-medium text-slate-700 mb-1">Temporary Password (min 6 chars)</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Issued temporary password"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md"
        >
          {submitting ? 'Creating Account...' : `Create ${role.toUpperCase()} Login`}
        </button>
      </form>

      {/* Registered Accounts Table */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">Registered Login Credentials ({filtered.length})</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, USN/ID..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-md bg-white"
            >
              <option value="">All Roles</option>
              <option value="student">Student</option>
              <option value="faculty">Faculty</option>
              <option value="hod">HOD</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Dept</th>
                <th className="px-4 py-2.5 font-medium">Username / ID</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{u.full_name}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 uppercase font-mono text-[11px] bg-slate-100 border border-slate-200 rounded">
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono">{u.department_code}</td>
                  <td className="px-4 py-3 font-mono text-blue-900">{u.usn || u.faculty_id || u.username}</td>
                  <td className="px-4 py-3 text-slate-600">{u.email}</td>
                  <td className="px-4 py-3">
                    {u.role === 'admin' ? (
                      <span className="text-slate-400">Protected</span>
                    ) : confirmDeleteId === u.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(u.id)}
                          className="px-2.5 py-1 text-[11px] font-medium text-white bg-red-700 hover:bg-red-800 rounded"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] text-slate-600 border border-slate-300 rounded"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(u.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
