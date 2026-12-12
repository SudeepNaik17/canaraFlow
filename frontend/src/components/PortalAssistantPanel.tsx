import React, { useEffect, useRef, useState } from 'react'
import { BookOpen, Bot, CheckCircle2, Pause, Send, User } from 'lucide-react'
import { apiRequest } from '../services/api'
import type { AssistantChatResponse, RagSource, UserRole } from '../types'
import { StatusBadge } from './StatusBadge'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  meta?: {
    request_created: boolean
    request_code?: string | null
    assigned_authority?: string | null
    assigned_department?: string | null
    workflow_status?: string | null
    sources?: RagSource[]
  }
}

const PROMPTS_BY_ROLE: Record<UserRole, string[]> = {
  student: [
    'I need medical leave from 2026-12-18 to 2026-12-19 due to fever',
    'My semester fee receipt is not updated after online payment',
    'I need a Bonafide Certificate for passport renewal',
    'What is the minimum attendance policy for semester exams?',
  ],
  faculty: [
    'Show my assigned mentees list',
    'I need leave from 2026-12-20 to 2026-12-21 to attend an IEEE conference',
    'My November salary has not been credited yet',
    'What is the leave approval policy?',
  ],
  hod: [
    'Give me the mentors list and mentee counts in my department',
    'My November HOD allowance has a discrepancy',
    'What is the minimum attendance requirement for condonation?',
  ],
  admin: [
    'Show recent incoming requests and user summary',
    'What is the certificate issuance eligibility policy?',
  ],
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-black/5 font-mono text-[11px]">
          {part.slice(1, -1)}
        </code>
      )
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>
  })
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(trimmed)
}

function FormattedMessageContent({ content, isTyping }: { content: string; isTyping: boolean }) {
  const lines = content.split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // Markdown table detection
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableRow(line)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim().includes('|') && !isTableSeparator(lines[i])) {
        rows.push(parseTableRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5 font-semibold text-slate-800 whitespace-nowrap">
                    {renderInlineMarkdown(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 text-slate-700">
                      {renderInlineMarkdown(r[ci] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // Headings
    if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      const clean = trimmed.replace(/^#{1,3}\s+/, '')
      blocks.push(
        <div key={`h-${i}`} className="font-semibold text-slate-900 mt-2 mb-1">
          {renderInlineMarkdown(clean)}
        </div>
      )
      i++
      continue
    }

    // Bullet / numbered list
    if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const listItems: string[] = []
      while (i < lines.length && (/^[-*]\s+/.test(lines[i].trim()) || /^\d+\.\s+/.test(lines[i].trim()))) {
        listItems.push(lines[i].trim().replace(/^([-*]|\d+\.)\s+/, ''))
        i++
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-4 space-y-1 my-1">
          {listItems.map((item, li) => (
            <li key={li}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      )
      continue
    }

    // Blank line
    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />)
      i++
      continue
    }

    // Regular paragraph line
    blocks.push(
      <div key={`p-${i}`} className="leading-relaxed">
        {renderInlineMarkdown(line)}
      </div>
    )
    i++
  }

  return (
    <div className="space-y-0.5">
      {blocks}
      {isTyping && (
        <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-slate-700 animate-pulse" />
      )}
    </div>
  )
}

export function PortalAssistantPanel({
  role,
  onRequestCreated,
}: {
  role: UserRole
  onRequestCreated?: () => void
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Describe your leave, fee, document, or salary request in plain language, or ask a question about institutional policies or live portal data. Verified requests are routed automatically.',
    },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [typingMsgId, setTypingMsgId] = useState<string | null>(null)

  const abortControllerRef = useRef<AbortController | null>(null)
  const typingTimerRef = useRef<number | null>(null)
  const messagesContainerRef = useRef<HTMLDivElement | null>(null)

  const clearTypingTimer = () => {
    if (typingTimerRef.current !== null) {
      window.clearInterval(typingTimerRef.current)
      typingTimerRef.current = null
    }
  }

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
      clearTypingTimer()
    }
  }, [])

  useEffect(() => {
    const el = messagesContainerRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages, sending])

  const stopExecution = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
    clearTypingTimer()
    setSending(false)
    setTypingMsgId(null)
  }

  const animateAssistantReply = (msgId: string, fullText: string, meta?: ChatMessage['meta']) => {
    clearTypingTimer()
    setMessages((prev) => [
      ...prev,
      {
        id: msgId,
        role: 'assistant',
        content: '',
        meta,
      },
    ])
    setTypingMsgId(msgId)

    let cursor = 0
    const stepSize = Math.max(2, Math.ceil(fullText.length / 80))
    typingTimerRef.current = window.setInterval(() => {
      cursor = Math.min(fullText.length, cursor + stepSize)
      const slice = fullText.slice(0, cursor)
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, content: slice } : m)))
      if (cursor >= fullText.length) {
        clearTypingTimer()
        setTypingMsgId(null)
      }
    }, 18)
  }

  const sendMessage = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || sending || typingMsgId !== null) return

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', content: trimmed }
    const history = messages.filter((m) => m.id !== 'welcome').map((m) => ({ role: m.role, content: m.content }))

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setSending(true)

    const controller = new AbortController()
    abortControllerRef.current = controller

    try {
      const res = await apiRequest<AssistantChatResponse>('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed, conversation_history: history }),
        signal: controller.signal,
      })

      abortControllerRef.current = null
      setSending(false)
      if (res.request_created && onRequestCreated) {
        onRequestCreated()
      }

      animateAssistantReply(`a-${Date.now()}`, res.reply, {
        request_created: res.request_created,
        request_code: res.request_code,
        assigned_authority: res.assigned_authority,
        assigned_department: res.assigned_department,
        workflow_status: res.workflow_status,
        sources: res.sources,
      })
    } catch (err) {
      abortControllerRef.current = null
      setSending(false)
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMessages((prev) => [
          ...prev,
          {
            id: `stopped-${Date.now()}`,
            role: 'assistant',
            content: 'Execution paused by user.',
          },
        ])
        return
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Assistant request failed.',
        },
      ])
    }
  }

  const isBusy = sending || typingMsgId !== null

  return (
    <div className="w-full">
      <div className="bg-white border border-slate-200 rounded-md shadow-sm flex flex-col h-[calc(100vh-270px)] min-h-[360px] max-h-[520px]">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap gap-2">
          {(PROMPTS_BY_ROLE[role] || []).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setInput(p)}
              className="px-2.5 py-1 text-[11px] text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded"
            >
              {p}
            </button>
          ))}
        </div>

        <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m) => (
            <div key={m.id} className={`flex items-start gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {m.role === 'assistant' && (
                <div className="w-7 h-7 rounded bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-[85%] rounded-md p-3 text-xs border ${
                  m.role === 'user'
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-slate-50 text-slate-900 border-slate-200'
                }`}
              >
                {m.role === 'assistant' ? (
                  <FormattedMessageContent content={m.content} isTyping={typingMsgId === m.id} />
                ) : (
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                )}
                {m.meta?.request_created && m.meta.request_code && typingMsgId !== m.id && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="font-mono font-semibold text-blue-900">{m.meta.request_code}</span>
                    {m.meta.workflow_status && <StatusBadge value={m.meta.workflow_status} />}
                    <span className="text-slate-600">
                      Routed to {m.meta.assigned_authority} ({m.meta.assigned_department})
                    </span>
                  </div>
                )}
                {m.meta?.sources && m.meta.sources.length > 0 && typingMsgId !== m.id && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200 space-y-1">
                    <div className="flex items-center gap-1 font-semibold text-slate-700">
                      <BookOpen className="w-3 h-3" />
                      <span>Policy Citations</span>
                    </div>
                    {m.meta.sources.map((s, idx) => (
                      <div key={idx} className="p-2 bg-white border border-slate-200 rounded text-[11px] text-slate-700">
                        <span className="font-mono font-semibold text-blue-900">{s.doc_code}</span> · {s.title} ({s.section})
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {m.role === 'user' && (
                <div className="w-7 h-7 rounded bg-slate-200 text-slate-800 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {/* Animated AI Thinking / Typing Bubble while waiting for response */}
          {sending && (
            <div className="flex items-start gap-2.5 justify-start">
              <div className="w-7 h-7 rounded bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="rounded-md px-3.5 py-3 text-xs border bg-slate-50 text-slate-700 border-slate-200 flex items-center gap-2">
                <span className="flex items-center gap-1" aria-label="AI is typing">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-600 animate-bounce [animation-delay:0ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-600 animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-600 animate-bounce [animation-delay:300ms]" />
                </span>
                <span className="text-[11px] font-medium text-slate-500">AI is typing...</span>
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!isBusy) sendMessage(input)
          }}
          className="p-3.5 border-t border-slate-200 flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your request, policy question, or ask for portal data..."
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
          />
          {isBusy ? (
            <button
              type="button"
              onClick={stopExecution}
              aria-label="Pause execution"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
