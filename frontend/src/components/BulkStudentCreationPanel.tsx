import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, FileSpreadsheet, Upload, UserPlus, XCircle } from 'lucide-react'
import { apiRequest } from '../services/api'

interface PreviewRow {
  row_number: number
  student_name: string
  usn: string
  email: string
  password: string
  department_code: string
  semester: number
  is_valid: boolean
  errors: string[]
}

interface PreviewResponse {
  trace_id: string
  filename: string
  total_rows: number
  valid_count: number
  invalid_count: number
  summary: string
  rows: PreviewRow[]
}

interface ConfirmReport {
  batch_id: number
  filename: string
  total_rows: number
  success_count: number
  failed_count: number
  created: { id: number; student_name: string; usn: string; email: string; department_code: string }[]
  failed: { usn: string; email: string; reason: string }[]
}

interface HistoryRow {
  id: number
  filename: string
  total_rows: number
  success_count: number
  failed_count: number
  created_at: string
}

export function BulkStudentCreationPanel() {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<PreviewResponse | null>(null)
  const [report, setReport] = useState<ConfirmReport | null>(null)
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const loadHistory = useCallback(async () => {
    try {
      const rows = await apiRequest<HistoryRow[]>('/api/admin/students/bulk-history')
      setHistory(rows)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const handlePreview = async (selectedFile: File | null) => {
    if (!selectedFile) return
    setFile(selectedFile)
    setError('')
    setReport(null)
    setBusy(true)
    const form = new FormData()
    form.append('file', selectedFile)
    try {
      const res = await apiRequest<PreviewResponse>('/api/admin/students/bulk-preview', {
        method: 'POST',
        body: form,
      })
      setPreview(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV validation failed')
    } finally {
      setBusy(false)
    }
  }

  const handleConfirm = async () => {
    if (!preview) return
    const validRows = preview.rows.filter((r) => r.is_valid)
    if (validRows.length === 0) {
      setError('No valid rows available to create accounts.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await apiRequest<ConfirmReport>('/api/admin/students/bulk-confirm', {
        method: 'POST',
        body: JSON.stringify({
          filename: preview.filename,
          rows: validRows.map((r) => ({
            student_name: r.student_name,
            usn: r.usn,
            email: r.email,
            password: r.password,
            department_code: r.department_code,
            semester: r.semester,
          })),
        }),
      })
      setReport(res)
      setPreview(null)
      setFile(null)
      await loadHistory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account creation failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <div className="bg-white border border-slate-200 rounded-md p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Bulk Student Account Creation</h2>
            <p className="text-xs text-slate-500">
              Upload a CSV file (`Student Name, USN, Email, Password, Department, Semester`). The Administration Agent validates duplicates, semester (1–8), and department assignments before creation.
            </p>
          </div>
          <span className="px-2.5 py-1 text-[11px] font-mono bg-blue-50 text-blue-900 border border-blue-200 rounded">
            Passwords hashed + Temp password reset enforced
          </span>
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
            {file ? `Selected: ${file.name}` : 'Click to select or drag and drop a student CSV file'}
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            Supports comma (,) or pipe (|) delimited CSV with columns: Student Name, USN, Email, Password, Department, Semester
          </span>
          <input
            type="file"
            accept=".csv,.txt"
            className="hidden"
            onChange={(e) => handlePreview(e.target.files?.[0] || null)}
          />
        </label>

        {error && <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">{error}</div>}
      </div>

      {/* Preview Table */}
      {preview && (
        <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Validation Preview — {preview.filename}</h3>
              <p className="text-xs text-slate-600">{preview.summary}</p>
            </div>
            <button
              type="button"
              disabled={busy || preview.valid_count === 0}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Confirm & Create {preview.valid_count} Account(s)</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Row</th>
                  <th className="px-4 py-2.5 font-medium">Student Name</th>
                  <th className="px-4 py-2.5 font-medium">USN</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">Dept</th>
                  <th className="px-4 py-2.5 font-medium">Semester</th>
                  <th className="px-4 py-2.5 font-medium">Validation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {preview.rows.map((r) => (
                  <tr key={r.row_number} className={r.is_valid ? '' : 'bg-red-50/40'}>
                    <td className="px-4 py-2.5 font-mono">{r.row_number}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.student_name}</td>
                    <td className="px-4 py-2.5 font-mono">{r.usn}</td>
                    <td className="px-4 py-2.5">{r.email}</td>
                    <td className="px-4 py-2.5 font-mono">{r.department_code}</td>
                    <td className="px-4 py-2.5 font-mono">{r.semester >= 1 && r.semester <= 8 ? `Sem ${r.semester}` : '-'}</td>
                    <td className="px-4 py-2.5">
                      {r.is_valid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Valid</span>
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

      {/* Creation Report */}
      {report && (
        <div className="bg-white border border-emerald-200 rounded-md p-5 shadow-sm space-y-3 text-xs">
          <div className="font-semibold text-sm text-emerald-900">
            Account Creation Report (Batch #{report.batch_id})
          </div>
          <div className="flex gap-4">
            <span>Total Processed: <strong>{report.total_rows}</strong></span>
            <span className="text-emerald-800">Created: <strong>{report.success_count}</strong></span>
            <span className="text-red-800">Failed: <strong>{report.failed_count}</strong></span>
          </div>
          {report.created.length > 0 && (
            <div className="text-slate-700">
              Created USNs: <span className="font-mono">{report.created.map((c) => c.usn).join(', ')}</span>
            </div>
          )}
        </div>
      )}

      {/* Upload History */}
      <div className="bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-blue-900" />
          <h3 className="text-sm font-semibold text-slate-900">Account Creation History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Batch</th>
                <th className="px-4 py-2.5 font-medium">Filename</th>
                <th className="px-4 py-2.5 font-medium">Total</th>
                <th className="px-4 py-2.5 font-medium">Created</th>
                <th className="px-4 py-2.5 font-medium">Failed</th>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-5 text-center text-slate-500">
                    No bulk student account uploads yet.
                  </td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-mono">#{h.id}</td>
                    <td className="px-4 py-2.5 font-medium">{h.filename}</td>
                    <td className="px-4 py-2.5 font-mono">{h.total_rows}</td>
                    <td className="px-4 py-2.5 font-mono text-emerald-700">{h.success_count}</td>
                    <td className="px-4 py-2.5 font-mono text-red-700">{h.failed_count}</td>
                    <td className="px-4 py-2.5 text-slate-500">{new Date(h.created_at).toLocaleString()}</td>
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
