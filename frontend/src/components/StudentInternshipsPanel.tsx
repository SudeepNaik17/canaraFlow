import React, { useCallback, useEffect, useState } from 'react'
import { Award, Briefcase, CheckCircle2, Clock, FileUp, MapPin, ShieldCheck, Sparkles, X } from 'lucide-react'
import { apiRequest } from '../services/api'
import { InternshipAssessmentModal, type AssessmentSessionData } from './InternshipAssessmentModal'

interface InternshipApplicationInfo {
  id: number
  status: string
  resume_filename?: string | null
  parsed_skills: string[]
  parsed_projects: string[]
  resume_summary?: string | null
  voice_score?: number | null
  coding_score?: number | null
  integrity_score?: number | null
  total_score?: number | null
  integrity_status?: string | null
  final_verdict?: string | null
  ai_feedback?: {
    voice_feedback?: string
    coding_feedback?: string
    integrity_summary?: string
  }
  tab_switch_count: number
  paste_violation_count: number
  screen_share_stopped: boolean
  completed_at?: string | null
}

interface InternshipListingItem {
  id: number
  company_name: string
  role_title: string
  category: string
  stipend: string
  duration: string
  location: string
  tech_stack: string[]
  interview_duration_mins: number
  min_cgpa: number
  eligible_branches: string
  package_lpa: string
  description: string
  application?: InternshipApplicationInfo | null
}

export function StudentInternshipsPanel() {
  const [listings, setListings] = useState<InternshipListingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [activeListing, setActiveListing] = useState<InternshipListingItem | null>(null)
  const [resumeFile, setResumeFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [starting, setStarting] = useState(false)
  const [assessmentSession, setAssessmentSession] = useState<AssessmentSessionData | null>(null)
  const [scorecardItem, setScorecardItem] = useState<InternshipListingItem | null>(null)
  const [error, setError] = useState('')

  const loadInternships = useCallback(async () => {
    try {
      const rows = await apiRequest<InternshipListingItem[]>('/api/placements/internships')
      setListings(rows)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load internships.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadInternships()
  }, [loadInternships])

  const handleUploadResume = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeListing || !resumeFile) return
    setUploading(true)
    setError('')
    try {
      const form = new FormData()
      form.append('file', resumeFile)
      const updated = await apiRequest<InternshipListingItem>(
        `/api/placements/internships/${activeListing.id}/upload-resume`,
        { method: 'POST', body: form }
      )
      setActiveListing(updated)
      setResumeFile(null)
      await loadInternships()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resume upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleStartAssessment = async (appId: number) => {
    setStarting(true)
    setError('')
    try {
      const session = await apiRequest<AssessmentSessionData>(
        `/api/placements/applications/${appId}/start-session`,
        { method: 'POST' }
      )
      setActiveListing(null)
      setAssessmentSession(session)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start AI assessment.')
    } finally {
      setStarting(false)
    }
  }

  const renderStatusPill = (app?: InternshipApplicationInfo | null) => {
    const st = app?.status || 'Not Applied'
    if (st === 'Qualified') {
      return (
        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-semibold">
          Qualified — Score: {app?.total_score}/100
        </span>
      )
    }
    if (st === 'Not Qualified') {
      return (
        <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-900 border border-red-300 text-[11px] font-semibold">
          Not Qualified — Score: {app?.total_score}/100
        </span>
      )
    }
    if (st === 'Resume Uploaded' || st === 'AI Interview Pending') {
      return (
        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold">
          {st}
        </span>
      )
    }
    return (
      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold">
        Not Applied
      </span>
    )
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-6 text-xs text-slate-500">
        Loading curated internships...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 text-xs rounded-md border bg-red-50 border-red-200 text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {listings.map((item) => {
          const app = item.application
          const isCompleted = app?.status === 'Qualified' || app?.status === 'Not Qualified'
          return (
            <div
              key={item.id}
              className="bg-white border border-slate-200 rounded-md p-5 shadow-sm flex flex-col justify-between space-y-4 text-xs"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-slate-800" />
                      <h3 className="text-base font-semibold text-slate-900">{item.company_name}</h3>
                    </div>
                    <p className="text-xs font-medium text-slate-700 mt-0.5">{item.role_title}</p>
                  </div>
                  {renderStatusPill(app)}
                </div>

                <p className="text-slate-600 leading-relaxed">{item.description}</p>

                <div className="flex flex-wrap gap-1.5">
                  {item.tech_stack.map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] text-slate-700"
                    >
                      {t}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-slate-600">
                  <div>Stipend: <strong className="text-slate-900">{item.stipend}</strong></div>
                  <div>Duration: <strong className="text-slate-900">{item.duration}</strong></div>
                  <div className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>AI Interview: <strong className="text-slate-900">{item.interview_duration_mins} mins</strong></span>
                  </div>
                  <div className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{item.location}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                {isCompleted ? (
                  <button
                    type="button"
                    onClick={() => setScorecardItem(item)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    <Award className="w-4 h-4" />
                    <span>View Qualification Scorecard</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError('')
                      setActiveListing(item)
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {app?.status === 'Resume Uploaded'
                        ? 'Resume Verified — Launch AI Qualification'
                        : 'Apply & Start AI Qualification'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Step 1 Modal: Resume Upload & Parsing */}
      {activeListing && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-5 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {activeListing.company_name} — {activeListing.role_title}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  Step 1: Upload &amp; Verify Resume before launching the {activeListing.interview_duration_mins}-min AI Assessment.
                </p>
              </div>
              <button type="button" onClick={() => setActiveListing(null)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeListing.application?.resume_filename && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-emerald-950">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>Resume Verified — {activeListing.application.resume_filename}</span>
                </div>
                <p className="text-[11px] text-emerald-800">{activeListing.application.resume_summary}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeListing.application.parsed_skills.map((sk) => (
                    <span key={sk} className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] font-medium">
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleUploadResume} className="space-y-3">
              <label className="block font-medium text-slate-700">
                {activeListing.application?.resume_filename ? 'Upload Updated Resume (PDF / DOCX / TXT)' : 'Upload Resume (PDF / DOCX / TXT)'}
              </label>
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                required
                onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600"
              />
              <button
                type="submit"
                disabled={uploading || !resumeFile}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md cursor-pointer"
              >
                <FileUp className="w-4 h-4" />
                <span>{uploading ? 'Parsing Resume...' : 'Upload & Parse Resume'}</span>
              </button>
            </form>

            {activeListing.application && (
              <div className="pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => handleStartAssessment(activeListing.application!.id)}
                  className="w-full py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md cursor-pointer"
                >
                  {starting ? 'Preparing Questions & Coding Environment...' : 'Proceed to Proctoring & AI Interview'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Qualification Scorecard Modal */}
      {scorecardItem && scorecardItem.application && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-xl w-full p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Qualification Scorecard — {scorecardItem.company_name}
                </h3>
                <p className="text-slate-500">{scorecardItem.role_title}</p>
              </div>
              <button type="button" onClick={() => setScorecardItem(null)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Total Score</div>
                <div className="text-xl font-bold text-slate-900">{scorecardItem.application.total_score}/100</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Voice (40%)</div>
                <div className="text-lg font-bold text-slate-900">{scorecardItem.application.voice_score}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Coding (40%)</div>
                <div className="text-lg font-bold text-slate-900">{scorecardItem.application.coding_score}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] text-slate-500">Integrity (20%)</div>
                <div className="text-lg font-bold text-slate-900">{scorecardItem.application.integrity_score}%</div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between font-semibold text-slate-900">
                <span>Final Verdict: {scorecardItem.application.final_verdict}</span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  {scorecardItem.application.integrity_status}
                </span>
              </div>
              <p className="text-slate-600">{scorecardItem.application.ai_feedback?.voice_feedback}</p>
              <p className="text-slate-600">{scorecardItem.application.ai_feedback?.coding_feedback}</p>
              <p className="text-slate-500">{scorecardItem.application.ai_feedback?.integrity_summary}</p>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Proctored AI Assessment Workspace */}
      {assessmentSession && (
        <InternshipAssessmentModal
          session={assessmentSession}
          onClose={() => setAssessmentSession(null)}
          onCompleted={() => {
            setAssessmentSession(null)
            loadInternships()
          }}
        />
      )}
    </div>
  )
}
