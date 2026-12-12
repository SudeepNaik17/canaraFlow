import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Code2,
  Mic,
  MicOff,
  Monitor,
  Play,
  Send,
  ShieldAlert,
  Volume2,
  X,
} from 'lucide-react'
import { apiRequest } from '../services/api'

export interface CodingProblem {
  id: string
  title: string
  difficulty: string
  description: string
  constraints: string
  sample_input: string
  sample_output: string
  starter_code: Record<string, string>
}

export interface AssessmentSessionData {
  application_id: number
  duration_mins: number
  company_name: string
  role_title: string
  questions: string[]
  problems: CodingProblem[]
}

interface TestResult {
  name: string
  input: string
  expected: string
  actual: string
  passed: boolean
  runtime_ms: number
}

interface InternshipAssessmentModalProps {
  session: AssessmentSessionData
  onCompleted: () => void
  onClose: () => void
}

type Language = 'python' | 'javascript' | 'java' | 'cpp'

export function InternshipAssessmentModal({
  session,
  onCompleted,
  onClose,
}: InternshipAssessmentModalProps) {
  const [stage, setStage] = useState<'proctor_setup' | 'voice_phase' | 'coding_phase'>('proctor_setup')
  const [secondsLeft, setSecondsLeft] = useState(session.duration_mins * 60)

  // Proctoring media state
  const [screenActive, setScreenActive] = useState(false)
  const [camMicActive, setCamMicActive] = useState(false)
  const [mediaError, setMediaError] = useState('')
  const [audioLevel, setAudioLevel] = useState(0)
  const [tabSwitchCount, setTabSwitchCount] = useState(0)
  const [pasteViolationCount, setPasteViolationCount] = useState(0)
  const [screenStoppedFlag, setScreenStoppedFlag] = useState(false)
  const [proctorWarning, setProctorWarning] = useState('')

  // Voice phase state
  const [qIndex, setQIndex] = useState(0)
  const [answers, setAnswers] = useState<string[]>(() => session.questions.map(() => ''))
  const [listening, setListening] = useState(false)
  const [aiSpeaking, setAiSpeaking] = useState(false)
  const [processingVoice, setProcessingVoice] = useState(false)
  const [speechSupported, setSpeechSupported] = useState(false)

  // Coding phase state
  const [probIndex, setProbIndex] = useState(0)
  const [language, setLanguage] = useState<Language>('python')
  const [codeMap, setCodeMap] = useState<Record<string, Record<Language, string>>>(() => {
    const init: Record<string, Record<Language, string>> = {}
    for (const p of session.problems) {
      init[p.id] = {
        python: p.starter_code.python || '',
        javascript: p.starter_code.javascript || '',
        java: p.starter_code.java || '',
        cpp: p.starter_code.cpp || '',
      }
    }
    return init
  })
  const [customInput, setCustomInput] = useState('')
  const [runResults, setRunResults] = useState<TestResult[]>([])
  const [runningCode, setRunningCode] = useState(false)
  const [submittingCode, setSubmittingCode] = useState(false)
  const [submitSummary, setSubmitSummary] = useState<Record<string, string>>({})
  const [finishing, setFinishing] = useState(false)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const camStreamRef = useRef<MediaStream | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const hasSpokenRef = useRef(false)
  const silenceStartRef = useRef<number | null>(null)
  const audioAnimRef = useRef<number>(0)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const finishedRef = useRef(false)

  const currentProblem = session.problems[probIndex]
  const currentCode = currentProblem ? codeMap[currentProblem.id]?.[language] || '' : ''

  const logProctorEvent = useCallback(
    async (eventType: string, details?: string) => {
      try {
        const res = await apiRequest<{
          tab_switch_count: number
          paste_violation_count: number
          screen_share_stopped: boolean
        }>(`/api/placements/applications/${session.application_id}/proctor-event`, {
          method: 'POST',
          body: JSON.stringify({ event_type: eventType, details }),
        })
        setTabSwitchCount(res.tab_switch_count)
        setPasteViolationCount(res.paste_violation_count)
        setScreenStoppedFlag(res.screen_share_stopped)
      } catch {
        // ignore network hiccup during proctoring
      }
    },
    [session.application_id]
  )

  const cleanupMedia = useCallback(() => {
    if (audioAnimRef.current) cancelAnimationFrame(audioAnimRef.current)
    audioCtxRef.current?.close().catch(() => {})
    screenStreamRef.current?.getTracks().forEach((t) => t.stop())
    camStreamRef.current?.getTracks().forEach((t) => t.stop())
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop()
      }
    } catch {
      // ignore
    }
    window.speechSynthesis?.cancel()
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  useEffect(() => {
    setSpeechSupported(typeof MediaRecorder !== 'undefined')
    return () => cleanupMedia()
  }, [cleanupMedia])

  // Attach webcam stream to video element when active
  useEffect(() => {
    if (videoRef.current && camStreamRef.current) {
      videoRef.current.srcObject = camStreamRef.current
    }
  }, [camMicActive, stage])

  const handleFinishAssessment = useCallback(async () => {
    if (finishedRef.current) return
    finishedRef.current = true
    setFinishing(true)
    try {
      const voiceQa = session.questions.map((q, idx) => ({
        question: q,
        answer: answers[idx] || '',
      }))
      await apiRequest(`/api/placements/applications/${session.application_id}/finish`, {
        method: 'POST',
        body: JSON.stringify({ voice_qa: voiceQa }),
      })
      cleanupMedia()
      onCompleted()
    } catch {
      finishedRef.current = false
      setFinishing(false)
    }
  }, [answers, cleanupMedia, onCompleted, session.application_id, session.questions])

  // Strict countdown timer once assessment starts
  useEffect(() => {
    if (stage === 'proctor_setup') return
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer)
          handleFinishAssessment()
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [stage, handleFinishAssessment])

  // Anti-cheating listeners: visibilitychange, blur, fullscreenchange
  useEffect(() => {
    if (stage === 'proctor_setup') return

    const onVisibility = () => {
      if (document.hidden) {
        setProctorWarning('Tab switch detected! This violation has been logged.')
        logProctorEvent('tab_switch', 'Document hidden during timed assessment')
      }
    }
    const onBlur = () => {
      setProctorWarning('Window focus lost! Stay inside the assessment window.')
      logProctorEvent('window_blur', 'Window lost focus')
    }
    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        setProctorWarning('Fullscreen exited! Please remain in fullscreen mode.')
        logProctorEvent('fullscreen_exit', 'Student exited fullscreen')
      }
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [stage, logProctorEvent])

  const requestScreenShare = async () => {
    setMediaError('')
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'monitor' } as any,
        audio: false,
      })
      screenStreamRef.current = stream
      setScreenActive(true)
      const track = stream.getVideoTracks()[0]
      if (track) {
        track.onended = () => {
          setScreenActive(false)
          setProctorWarning('CRITICAL: Screen sharing was stopped mid-interview!')
          logProctorEvent('screen_share_stopped', 'DisplayMedia track ended by user')
        }
      }
    } catch {
      setMediaError('Screen sharing permission is required to proceed.')
    }
  }

  const requestCameraMic = async () => {
    setMediaError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      camStreamRef.current = stream
      setCamMicActive(true)

      // Live audio waveform level
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      if (AudioCtx) {
        const ctx = new AudioCtx()
        audioCtxRef.current = ctx
        const src = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 64
        src.connect(analyser)
        const dataArr = new Uint8Array(analyser.frequencyBinCount)
        const tick = () => {
          analyser.getByteFrequencyData(dataArr)
          const avg = dataArr.reduce((a, b) => a + b, 0) / Math.max(1, dataArr.length)
          setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)))
          audioAnimRef.current = requestAnimationFrame(tick)
        }
        audioAnimRef.current = requestAnimationFrame(tick)
      }
    } catch {
      setMediaError('Camera and Microphone permissions are required for proctoring.')
    }
  }

  const submitRecordedAudio = useCallback(
    async (blob: Blob, targetIdx: number) => {
      if (processingVoice) return
      setProcessingVoice(true)
      const currentQ = session.questions[targetIdx] || ''
      let transcriptText = ''
      let aiFeedbackLine = 'Thank you for sharing that.'

      try {
        const form = new FormData()
        form.append('question', currentQ)
        form.append('audio', blob, 'answer.webm')
        const res = await apiRequest<{ transcript: string; reply: string }>(
          `/api/placements/applications/${session.application_id}/voice-audio`,
          { method: 'POST', body: form }
        )
        transcriptText = res.transcript || ''
        if (res.reply) aiFeedbackLine = res.reply
      } catch {
        // fallback
      } finally {
        setProcessingVoice(false)
      }

      if (transcriptText) {
        setAnswers((prev) => prev.map((a, idx) => (idx === targetIdx ? transcriptText : a)))
      }

      const nextIdx = targetIdx + 1
      if (nextIdx < session.questions.length) {
        setQIndex(nextIdx)
        const combinedSpeech = `${aiFeedbackLine} Next question: ${session.questions[nextIdx]}`
        speakTextRef.current(combinedSpeech, true, nextIdx)
      } else {
        speakTextRef.current(`${aiFeedbackLine} Great, let us now proceed to the coding round.`, false, targetIdx)
        window.setTimeout(() => setStage('coding_phase'), 2600)
      }
    },
    [processingVoice, session.application_id, session.questions]
  )

  const startVoiceCapture = useCallback(
    (targetIdx: number) => {
      const audioTrack = camStreamRef.current?.getAudioTracks()[0]
      if (!audioTrack || typeof MediaRecorder === 'undefined') {
        setListening(false)
        return
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop()
        }
      } catch {
        // ignore
      }
      const audioOnlyStream = new MediaStream([audioTrack])
      const recorder = new MediaRecorder(audioOnlyStream)
      audioChunksRef.current = []
      hasSpokenRef.current = false
      silenceStartRef.current = null

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data)
        }
      }
      recorder.onstop = () => {
        setListening(false)
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        audioChunksRef.current = []
        if (blob.size > 500 && !finishedRef.current) {
          submitRecordedAudio(blob, targetIdx)
        }
      }
      mediaRecorderRef.current = recorder
      recorder.start(250)
      setListening(true)
    },
    [submitRecordedAudio]
  )

  const speakTextRef = useRef<(text: string, autoStartMicAfter?: boolean, targetIdx?: number) => void>(() => {})

  const speakText = useCallback(
    (text: string, autoStartMicAfter = false, targetIdx = 0) => {
      if (!window.speechSynthesis) {
        if (autoStartMicAfter) startVoiceCapture(targetIdx)
        return
      }
      window.speechSynthesis.cancel()
      setAiSpeaking(true)
      const utter = new SpeechSynthesisUtterance(text)
      utter.rate = 1.0
      utter.onend = () => {
        setAiSpeaking(false)
        if (autoStartMicAfter) {
          startVoiceCapture(targetIdx)
        }
      }
      utter.onerror = () => {
        setAiSpeaking(false)
        if (autoStartMicAfter) {
          startVoiceCapture(targetIdx)
        }
      }
      window.speechSynthesis.speak(utter)
    },
    [startVoiceCapture]
  )

  useEffect(() => {
    speakTextRef.current = speakText
  }, [speakText])

  // Auto-submit after user speaks and then stays silent for 2.5 seconds
  useEffect(() => {
    if (stage !== 'voice_phase' || !listening || aiSpeaking || processingVoice) {
      silenceStartRef.current = null
      return
    }
    if (audioLevel > 10) {
      hasSpokenRef.current = true
      silenceStartRef.current = null
    } else if (hasSpokenRef.current && audioLevel < 8) {
      if (silenceStartRef.current === null) {
        silenceStartRef.current = Date.now()
      } else if (Date.now() - silenceStartRef.current >= 2500) {
        silenceStartRef.current = null
        hasSpokenRef.current = false
        try {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop()
          }
        } catch {
          // ignore
        }
      }
    }
  }, [stage, listening, aiSpeaking, processingVoice, audioLevel])

  const launchInterview = async () => {
    try {
      await document.documentElement.requestFullscreen?.()
    } catch {
      // fullscreen optional if browser blocks
    }
    setStage('voice_phase')
    speakText(session.questions[0] || '', true, 0)
  }

  const handleSubmitVoiceAnswer = async () => {
    if (processingVoice) return
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
      return
    }
    // If mic wasn't recording, advance manually
    const emptyBlob = new Blob([], { type: 'audio/webm' })
    await submitRecordedAudio(emptyBlob, qIndex)
  }

  const handleRunCode = async () => {
    if (!currentProblem) return
    setRunningCode(true)
    try {
      const res = await apiRequest<{ results: TestResult[] }>(
        `/api/placements/applications/${session.application_id}/run-code`,
        {
          method: 'POST',
          body: JSON.stringify({
            problem_id: currentProblem.id,
            language,
            code: currentCode,
            custom_input: customInput,
          }),
        }
      )
      setRunResults(res.results || [])
    } catch (err) {
      setRunResults([
        {
          name: 'Execution Error',
          input: customInput,
          expected: '-',
          actual: err instanceof Error ? err.message : 'Run failed',
          passed: false,
          runtime_ms: 0,
        },
      ])
    } finally {
      setRunningCode(false)
    }
  }

  const handleSubmitCode = async () => {
    if (!currentProblem) return
    setSubmittingCode(true)
    try {
      const res = await apiRequest<{
        passed_count: number
        total_count: number
        pass_pct: number
        runtime_ms: number
      }>(`/api/placements/applications/${session.application_id}/submit-code`, {
        method: 'POST',
        body: JSON.stringify({
          problem_id: currentProblem.id,
          language,
          code: currentCode,
        }),
      })
      setSubmitSummary((prev) => ({
        ...prev,
        [currentProblem.id]: `Passed ${res.passed_count}/${res.total_count} test cases (${res.pass_pct}%) · ${res.runtime_ms} ms`,
      }))
    } finally {
      setSubmittingCode(false)
    }
  }

  const handleCodePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text')
    if (pasted.length > 40) {
      e.preventDefault()
      setProctorWarning('Large external paste blocked! Type your own solution.')
      logProctorEvent('paste_violation', `Blocked paste of ${pasted.length} chars`)
    }
  }

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const secs = String(secondsLeft % 60).padStart(2, '0')

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-[#0B0A10] text-slate-100 flex flex-col">
      {/* Top Assessment Header */}
      <header className="px-5 py-3 border-b border-white/10 bg-[#14121C] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="px-2.5 py-1 rounded-lg bg-[#7C3AED]/20 border border-[#7C3AED]/40 text-xs font-bold text-[#C4B5FD]">
            {session.company_name}
          </div>
          <div>
            <div className="text-sm font-bold text-white">{session.role_title}</div>
            <div className="text-[11px] text-white/60">
              {stage === 'proctor_setup'
                ? 'Step 2: Proctoring & Device Setup'
                : stage === 'voice_phase'
                  ? 'Phase 1: Resume-Driven AI Voice Interview'
                  : 'Phase 2: HackerRank-Style AI Coding Round'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {stage !== 'proctor_setup' && (
            <>
              <div className="hidden sm:flex items-center gap-3 text-[11px]">
                <span className={`px-2.5 py-1 rounded-full border ${screenActive ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300' : 'bg-red-500/20 border-red-400/40 text-red-300'}`}>
                  {screenActive ? 'Screen Shared' : 'Screen Stopped'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-white/80">
                  Tab Flags: {tabSwitchCount} · Paste Flags: {pasteViolationCount}
                </span>
              </div>
              <div className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-mono text-sm font-bold border ${secondsLeft < 180 ? 'bg-red-500/20 border-red-400/50 text-red-300' : 'bg-white/10 border-white/15 text-white'}`}>
                <Clock className="w-4 h-4" />
                <span>{mins}:{secs}</span>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              cleanupMedia()
              onClose()
            }}
            className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
            title="Exit assessment"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {proctorWarning && (
        <div className="px-5 py-2 bg-red-600/25 border-b border-red-500/40 text-xs text-red-200 flex items-center justify-between">
          <div className="flex items-center gap-2 font-medium">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            <span>{proctorWarning}</span>
          </div>
          <button type="button" onClick={() => setProctorWarning('')} className="text-red-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* Stage 1: Proctoring Setup */}
      {stage === 'proctor_setup' && (
        <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
          <div className="max-w-2xl w-full rounded-3xl bg-white/[0.04] border border-white/10 p-8 space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white">Live Proctoring &amp; Permission Check</h2>
              <p className="text-xs sm:text-sm text-white/70 mt-1">
                Strict {session.duration_mins}-minute timed session. Screen sharing, webcam, and microphone are monitored for integrity.
              </p>
            </div>

            {mediaError && (
              <div className="p-3 rounded-xl bg-red-500/20 border border-red-400/40 text-xs text-red-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{mediaError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <Monitor className="w-5 h-5 text-[#A78BFA]" />
                  {screenActive && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
                </div>
                <div className="text-sm font-semibold text-white">1. Screen Sharing</div>
                <p className="text-xs text-white/65">Share your entire screen for the duration of the assessment.</p>
                <button
                  type="button"
                  onClick={requestScreenShare}
                  className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  {screenActive ? 'Screen Connected ✓' : 'Enable Screen Share'}
                </button>
              </div>

              <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <Camera className="w-5 h-5 text-sky-400" />
                  {camMicActive && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
                </div>
                <div className="text-sm font-semibold text-white">2. Webcam &amp; Microphone</div>
                <p className="text-xs text-white/65">Required for voice interview capture and live PiP preview.</p>
                <button
                  type="button"
                  onClick={requestCameraMic}
                  className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  {camMicActive ? 'Camera & Mic Ready ✓' : 'Enable Camera & Mic'}
                </button>
              </div>
            </div>

            {camMicActive && (
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-black/40 border border-white/10">
                <video ref={videoRef} autoPlay muted playsInline className="w-28 h-20 rounded-xl object-cover bg-black border border-white/20" />
                <div className="flex-1 space-y-2">
                  <div className="text-xs font-semibold text-white">Live Audio Input Level</div>
                  <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-100"
                      style={{ width: `${audioLevel}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!screenActive || !camMicActive}
              onClick={launchInterview}
              className="w-full py-3 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-40 text-white font-semibold text-sm transition-all cursor-pointer"
            >
              Start Timed AI Qualification ({session.duration_mins}:00)
            </button>
          </div>
        </div>
      )}

      {/* Stage 2: Phase 1 — Voice-Based AI Mock Interview (Zero Text Input) */}
      {stage === 'voice_phase' && (
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-7xl w-full mx-auto">
          <div className="lg:col-span-2 rounded-3xl bg-white/[0.04] border border-white/10 p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#A78BFA]">
                  Question {qIndex + 1} of {session.questions.length}
                </span>
                <button
                  type="button"
                  onClick={() => speakText(session.questions[qIndex] || '', true, qIndex)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Replay Question</span>
                </button>
              </div>

              <div className="p-6 rounded-2xl bg-white/[0.05] border border-white/10 text-base sm:text-xl font-semibold text-white leading-relaxed">
                {session.questions[qIndex]}
              </div>

              {/* Pure Voice Status & Audio Visualizer (No Text Field) */}
              <div className="p-8 rounded-2xl bg-black/40 border border-white/15 flex flex-col items-center justify-center text-center space-y-4">
                <div
                  className={`w-20 h-20 rounded-full flex items-center justify-center transition-all ${
                    aiSpeaking
                      ? 'bg-[#A78BFA]/25 border-2 border-[#A78BFA] animate-pulse'
                      : listening
                        ? 'bg-red-500/25 border-2 border-red-400 animate-pulse'
                        : 'bg-white/10 border border-white/20'
                  }`}
                >
                  {aiSpeaking ? (
                    <Volume2 className="w-8 h-8 text-[#C4B5FD]" />
                  ) : listening ? (
                    <Mic className="w-8 h-8 text-red-300" />
                  ) : (
                    <MicOff className="w-8 h-8 text-white/60" />
                  )}
                </div>

                <div className="space-y-1">
                  <div className="text-sm font-bold text-white">
                    {processingVoice
                      ? 'AI Interviewer is analyzing your spoken response...'
                      : aiSpeaking
                        ? 'AI Interviewer is speaking...'
                        : listening
                          ? 'Microphone Active — Speak Your Answer Now'
                          : speechSupported
                            ? 'Microphone Paused'
                            : 'Voice recognition requires Chrome or Edge'}
                  </div>
                  <p className="text-xs text-white/60">
                    Your microphone turns on automatically after the AI finishes asking each question.
                  </p>
                </div>

                <div className="w-full max-w-xs h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-100"
                    style={{ width: `${audioLevel}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
              {speechSupported && !listening && !aiSpeaking && !processingVoice ? (
                <button
                  type="button"
                  onClick={() => startVoiceCapture(qIndex)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>Resume Mic</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={processingVoice || aiSpeaking}
                  onClick={handleSubmitVoiceAnswer}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-[#07060E] hover:bg-white/90 disabled:opacity-50 text-xs font-bold cursor-pointer"
                >
                  <span>
                    {processingVoice
                      ? 'AI Responding...'
                      : qIndex < session.questions.length - 1
                        ? 'Finish Answer & Next'
                        : 'Finish Voice Interview'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    window.speechSynthesis?.cancel()
                    try {
                      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                        mediaRecorderRef.current.onstop = null
                        mediaRecorderRef.current.stop()
                      }
                    } catch {
                      // ignore
                    }
                    setListening(false)
                    setStage('coding_phase')
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold cursor-pointer"
                >
                  <Code2 className="w-4 h-4" />
                  <span>Proceed to Coding Round</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Proctoring PiP Card */}
          <div className="rounded-3xl bg-white/[0.04] border border-white/10 p-5 space-y-4 h-fit">
            <div className="text-xs font-bold uppercase tracking-wider text-white/75">
              Live Proctoring Feed
            </div>
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-44 rounded-2xl object-cover bg-black border border-white/15" />
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] text-white/70">
                <span>Mic Waveform</span>
                <span>{audioLevel}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-emerald-400 transition-all duration-100" style={{ width: `${audioLevel}%` }} />
              </div>
            </div>
            <div className="text-[11px] text-white/60 leading-relaxed">
              Keep your face visible and remain in this window. Switching tabs or stopping screen share is flagged automatically.
            </div>
          </div>
        </div>
      )}

      {/* Stage 3: Phase 2 — Side-by-Side HackerRank-Style Coding Workspace */}
      {stage === 'coding_phase' && currentProblem && (
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Pane: Problem Statement + Proctoring PiP */}
          <div className="lg:col-span-5 border-r border-white/10 flex flex-col overflow-hidden bg-[#0F0D16]">
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center gap-2 overflow-x-auto">
              {session.problems.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setProbIndex(idx)
                    setRunResults([])
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    idx === probIndex
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  Problem {idx + 1}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-white">{currentProblem.title}</h3>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-[11px] font-semibold text-amber-300">
                  {currentProblem.difficulty}
                </span>
              </div>

              <p className="text-sm text-white/80 leading-relaxed">{currentProblem.description}</p>

              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10">
                <div className="font-semibold text-white/90 mb-1">Constraints</div>
                <div className="font-mono text-white/70">{currentProblem.constraints}</div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10">
                  <div className="font-semibold text-white/75 mb-1">Sample Input</div>
                  <pre className="font-mono text-emerald-300 whitespace-pre-wrap">{currentProblem.sample_input}</pre>
                </div>
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10">
                  <div className="font-semibold text-white/75 mb-1">Sample Output</div>
                  <pre className="font-mono text-sky-300 whitespace-pre-wrap">{currentProblem.sample_output}</pre>
                </div>
              </div>

              {submitSummary[currentProblem.id] && (
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-semibold">
                  {submitSummary[currentProblem.id]}
                </div>
              )}

              {/* Compact PiP webcam */}
              <div className="pt-2 flex items-center gap-3">
                <video ref={videoRef} autoPlay muted playsInline className="w-24 h-16 rounded-xl object-cover bg-black border border-white/20" />
                <div className="text-[11px] text-white/60">
                  <div>Proctoring Active</div>
                  <div>{screenStoppedFlag ? 'Screen Share Stopped!' : 'Screen + Camera Monitored'}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Pane: Code Editor (Top) + Interactive Terminal (Bottom) */}
          <div className="lg:col-span-7 flex flex-col overflow-hidden">
            {/* Editor Toolbar */}
            <div className="px-4 py-2.5 border-b border-white/10 bg-[#14121C] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-white/70">Language:</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as Language)}
                  className="px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-xs text-white"
                >
                  <option value="python" className="bg-[#14121C]">Python 3</option>
                  <option value="javascript" className="bg-[#14121C]">JavaScript (Node)</option>
                  <option value="java" className="bg-[#14121C]">Java</option>
                  <option value="cpp" className="bg-[#14121C]">C++</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={runningCode}
                  onClick={handleRunCode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{runningCode ? 'Running...' : 'Run Code'}</span>
                </button>
                <button
                  type="button"
                  disabled={submittingCode}
                  onClick={handleSubmitCode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingCode ? 'Grading...' : 'Submit Solution'}</span>
                </button>
                <button
                  type="button"
                  disabled={finishing}
                  onClick={handleFinishAssessment}
                  className="px-3.5 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-semibold text-white cursor-pointer"
                >
                  {finishing ? 'Submitting...' : 'Finish Assessment'}
                </button>
              </div>
            </div>

            {/* Code Editor */}
            <div className="flex-1 min-h-0 flex bg-[#0B0A10]">
              <div className="w-10 py-3 px-2 text-right font-mono text-[11px] text-white/30 select-none bg-black/20 border-r border-white/5 overflow-hidden">
                {currentCode.split('\n').map((_, idx) => (
                  <div key={idx} className="leading-5">{idx + 1}</div>
                ))}
              </div>
              <textarea
                value={currentCode}
                onPaste={handleCodePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault()
                    const el = e.currentTarget
                    const start = el.selectionStart
                    const end = el.selectionEnd
                    const nextVal = currentCode.slice(0, start) + '    ' + currentCode.slice(end)
                    setCodeMap((prev) => ({
                      ...prev,
                      [currentProblem.id]: { ...prev[currentProblem.id], [language]: nextVal },
                    }))
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 4
                    })
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value
                  setCodeMap((prev) => ({
                    ...prev,
                    [currentProblem.id]: { ...prev[currentProblem.id], [language]: val },
                  }))
                }}
                spellCheck={false}
                className="flex-1 p-3 bg-transparent font-mono text-xs text-emerald-100 leading-5 resize-none focus:outline-none"
              />
            </div>

            {/* Interactive Terminal & Custom Test Runner */}
            <div className="h-52 border-t border-white/10 bg-[#12101A] p-3.5 flex flex-col gap-2.5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-white/70 mb-1">
                    Custom Input (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Leave blank to run sample test cases..."
                    className="w-full p-2 rounded-lg bg-black/40 border border-white/15 font-mono text-[11px] text-white"
                  />
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <div className="text-[11px] font-semibold text-white/70">Terminal Output</div>
                  {runResults.length === 0 ? (
                    <div className="p-3 rounded-lg bg-black/30 border border-white/10 text-[11px] text-white/50">
                      Click <strong>Run Code</strong> to test against sample cases or custom input.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {runResults.map((r, i) => (
                        <div
                          key={i}
                          className={`p-2.5 rounded-lg border text-[11px] font-mono ${
                            r.passed
                              ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                              : 'bg-red-500/10 border-red-400/30 text-red-200'
                          }`}
                        >
                          <div className="flex justify-between font-bold mb-1">
                            <span>{r.name}: {r.passed ? 'PASSED' : 'FAILED'}</span>
                            <span>{r.runtime_ms} ms</span>
                          </div>
                          <div>Your Output: {r.actual || '(empty)'}</div>
                          <div>Expected: {r.expected}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
