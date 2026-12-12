import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Download, FileSpreadsheet, Send, Upload, XCircle } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { apiRequest, getStoredToken, resolveApiUrl } from '../services/api'
import type { CourseOption } from '../types'

interface MarksPreviewRow {
  row_number: number
  student_user_id: number | null
  usn: string
  student_name: string
  marks_obtained: number | null
  maximum_marks: number | null
  percentage: number
  is_valid: boolean
  errors: string[]
}

interface MarksPreviewResponse {
  trace_id: string
  filename: string
  department_code: string
  academic_year: string
  semester: number
  course_id: number
  course_code: string
  course_name: string
  assessment_type: string
  total_rows: number
  valid_count: number
  invalid_count: number
  summary: string
  rows: MarksPreviewRow[]
}

interface MarksHistoryItem {
  id: number
  filename: string
  academic_year: string
  semester: number
  course_code: string
  assessment_type: string
  total_rows: number
  success_count: number
  failed_count: number
  is_published: boolean
  created_at: string
}

const ASSESSMENT_TYPES = [
  'Internal Assessment 1',
  'Internal Assessment 2',
  'Assignment',
  'Practical',
  'Final Examination',
]

export function HodBulkMarksPanel() {
  const { user } = useAuth()
  const [academicYear, setAcademicYear] = useState('2026-2027')
  const [semester, setSemester] = useState<number>(4)
  const [courses, setCourses] = useState<CourseOption[]>([])
  const [courseId, setCourseId] = useState<number>(0)
  const [assessmentType, setAssessmentType] = useState(ASSESSMENT_TYPES[0])
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<MarksPreviewResponse | null>(null)
  const [history, setHistory] = useState<MarksHistoryItem[]>([])
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const loadCourses = useCallback(async (sem: number) => {
    const rows = await apiRequest<CourseOption[]>(`/api/academic/courses?semester=${sem}`)
    setCourses(rows)
    setCourseId(rows.length > 0 ? rows[0].id : 0)
  }, [])

  const loadHistory = useCallback(async () => {
    const rows = await apiRequest<MarksHistoryItem[]>('/api/hod/marks/history')
    setHistory(rows)
  }, [])

  useEffect(() => {
    loadCourses(semester)
  }, [semester, loadCourses])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const handlePreview = async (selectedFile: File | null) => {
    if (!selectedFile) return
    if (!courseId) {
      setBanner({ type: 'err', text: 'Please select a valid Semester and Course before uploading marks.' })
      return
    }
    setFile(selectedFile)
    setBanner(null)
    setBusy(true)
    const form = new FormData()
    form.append('academic_year', academicYear)
    form.append('semester', String(semester))
    form.append('course_id', String(courseId))
    form.append('assessment_type', assessmentType)
    form.append('file', selectedFile)
    try {
      const res = await apiRequest<MarksPreviewResponse>('/api/hod/marks/preview', {
        method: 'POST',
        body: form,
      })
      setPreview(res)
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Marks CSV validation failed' })
    } finally {
      setBusy(false)
    }
  }

  const handleDownloadErrors = async () => {
    if (!preview) return
    const token = getStoredToken()
    const resp = await fetch(resolveApiUrl('/api/hod/marks/error-report'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(preview.rows),
    })
    const blob = await resp.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'marks_validation_errors.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const handleConfirmUpload = async () => {
    if (!preview) return
    const validRows = preview.rows.filter((r) => r.is_valid && r.student_user_id !== null)
    if (validRows.length === 0) return
    setBusy(true)
    setBanner(null)
    try {
      const res = await apiRequest<{ batch_id: number; saved_count: number }>('/api/hod/marks/confirm', {
        method: 'POST',
        body: JSON.stringify({
          filename: preview.filename,
          academic_year: preview.academic_year,
          semester: preview.semester,
          course_id: preview.course_id,
          assessment_type: preview.assessment_type,
          rows: validRows.map((r) => ({
            student_user_id: r.student_user_id,
            usn: r.usn,
            marks_obtained: r.marks_obtained,
            maximum_marks: r.maximum_marks,
          })),
        }),
      })
      setBanner({
        type: 'ok',
        text: `Saved ${res.saved_count} mark(s) in Batch #${res.batch_id}. Click "Publish Marks" below to release results to students.`,
      })
      setPreview(null)
      setFile(null)
      await loadHistory()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed' })
    } finally {
      setBusy(false)
    }
  }

  const handlePublish = async (batchId: number) => {
    setBanner(null)
    try {
      const res = await apiRequest<{ published_count: number }>(`/api/hod/marks/publish/${batchId}`, {
        method: 'POST',
      })
      setBanner({
        type: 'ok',
        text: `Published ${res.published_count} mark record(s) for Batch #${batchId}. Students have been notified.`,
      })
      await loadHistory()
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Publish failed' })
    }
  }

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

      {/* Step 1 & Step 2 */}
      <div className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Upload Student Marks (Bulk CSV)</h2>
          <p className="text-xs text-slate-500">
            Step 1: Select academic details · Step 2: Upload CSV · Step 3: Review AI validation preview · Step 4: Confirm & Publish.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Department</label>
            <input disabled value={user?.department_code || ''} className="w-full px-3 py-2 border border-slate-200 bg-slate-100 rounded-md font-mono" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Academic Year</label>
            <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
              <option value="2026-2027">2026-2027</option>
              <option value="2025-2026">2025-2026</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Semester</label>
            <select value={semester} onChange={(e) => setSemester(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>Semester {s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Course / Subject</label>
            <select value={courseId} onChange={(e) => setCourseId(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
              {courses.length === 0 ? (
                <option value={0}>No courses for Sem {semester}</option>
              ) : (
                courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Assessment Type</label>
            <select value={assessmentType} onChange={(e) => setAssessmentType(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white">
              {ASSESSMENT_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            handlePreview(e.dataTransfer.files?.[0] || null)
          }}
          className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-blue-900 rounded-md p-6 bg-slate-50 cursor-pointer text-center"
        >
          <Upload className="w-6 h-6 text-blue-900 mb-2" />
          <span className="text-xs font-medium text-slate-800">
            {file ? `Selected: ${file.name}` : 'Drag & drop or click to upload Marks CSV'}
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            Columns: USN, Student Name, Marks Obtained, Maximum Marks
          </span>
          <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => handlePreview(e.target.files?.[0] || null)} />
        </label>
      </div>

      {/* Step 3: Preview Table */}
      {preview && (
        <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Marks Preview — {preview.course_code} ({preview.assessment_type})
              </h3>
              <p className="text-xs text-slate-600">{preview.summary}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {preview.invalid_count > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadErrors}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Error Report</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy || preview.valid_count === 0}
                onClick={handleConfirmUpload}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md"
              >
                Confirm Upload ({preview.valid_count} Valid)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Row</th>
                  <th className="px-4 py-2.5 font-medium">USN</th>
                  <th className="px-4 py-2.5 font-medium">Student Name</th>
                  <th className="px-4 py-2.5 font-medium">Marks</th>
                  <th className="px-4 py-2.5 font-medium">Max</th>
                  <th className="px-4 py-2.5 font-medium">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {preview.rows.map((r) => (
                  <tr key={r.row_number} className={r.is_valid ? '' : 'bg-red-50/40'}>
                    <td className="px-4 py-2.5 font-mono">{r.row_number}</td>
                    <td className="px-4 py-2.5 font-mono">{r.usn}</td>
                    <td className="px-4 py-2.5 font-medium">{r.student_name}</td>
                    <td className="px-4 py-2.5 font-mono">{r.marks_obtained ?? '-'}</td>
                    <td className="px-4 py-2.5 font-mono">{r.maximum_marks ?? '-'}</td>
                    <td className="px-4 py-2.5">
                      {r.is_valid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Valid ({r.percentage}%)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-start gap-1 text-red-800">
                          <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{r.errors.join(' ')}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upload History & Publish */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-blue-900" />
          <h3 className="text-sm font-semibold text-slate-900">Marks Upload History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Batch</th>
                <th className="px-4 py-2.5 font-medium">Course</th>
                <th className="px-4 py-2.5 font-medium">Sem</th>
                <th className="px-4 py-2.5 font-medium">Assessment</th>
                <th className="px-4 py-2.5 font-medium">Saved</th>
                <th className="px-4 py-2.5 font-medium">Publish Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-5 text-center text-slate-500">No marks batches uploaded yet.</td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-mono">#{h.id}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-blue-900">{h.course_code}</td>
                    <td className="px-4 py-2.5">Sem {h.semester}</td>
                    <td className="px-4 py-2.5">{h.assessment_type}</td>
                    <td className="px-4 py-2.5 font-mono">{h.success_count}</td>
                    <td className="px-4 py-2.5">
                      {h.is_published ? (
                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                          Published
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePublish(h.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded"
                        >
                          <Send className="w-3 h-3" />
                          <span>Publish Marks</span>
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
  )
}
