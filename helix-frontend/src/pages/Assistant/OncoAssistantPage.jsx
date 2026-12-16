import { useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import {
  RiRobot2Line,
  RiSendPlane2Fill,
  RiDeleteBin6Line,
  RiAddLine,
  RiUserSearchLine,
  RiPulseLine,
  RiCalendarCheckLine,
  RiBarChartGroupedLine,
  RiErrorWarningLine,
  RiCloseLine,
  RiShieldCheckLine,
  RiRefreshLine,
} from 'react-icons/ri'
import assistantService from '../../services/assistantService'
import { selectUser } from '../../redux/slices/authSlice'
import { getAvatarInitial, useAvatarSource } from '../../lib/utils'
import './OncoAssistantPage.css'

const SUGGESTED_QUESTIONS = [
  {
    title: 'Find Patient Information',
    subtitle: 'Look up demographics, diagnosis & assigned doctor',
    question: 'Show patient profile for ICSR-00001',
    icon: RiUserSearchLine,
    tone: 'text-brand-blue dark:text-sky-400 bg-brand-blue/10 border-brand-blue/20',
  },
  {
    title: 'Check Active Treatments',
    subtitle: 'Count patients currently under active therapy',
    question: 'How many patients currently have active treatments?',
    icon: RiPulseLine,
    tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    title: 'View Upcoming Appointments',
    subtitle: 'Inspect scheduled visits for the next 7 days',
    question: 'Show upcoming appointments in the next 7 days',
    icon: RiCalendarCheckLine,
    tone: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
  },
  {
    title: 'Explore Cancer Statistics',
    subtitle: 'View cancer type distribution across the registry',
    question: 'Explore cancer type distribution and total patient statistics',
    icon: RiBarChartGroupedLine,
    tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
  },
]

/**
 * Safe Markdown renderer (React elements only — never uses dangerouslySetInnerHTML).
 * Supports **bold**, *italic*, `inline code`, and bullet lists (`- `).
 */
function renderInlineTokens(text, keyPrefix) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-bold text-ink-primary">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={`${keyPrefix}-${idx}`} className="italic">
          {part.slice(1, -1)}
        </em>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className="px-1.5 py-0.5 rounded bg-surface-hover dark:bg-slate-800 font-mono text-[11.5px] font-semibold text-brand-navy dark:text-sky-300"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    return <span key={`${keyPrefix}-${idx}`}>{part}</span>
  })
}

function SafeMarkdown({ content }) {
  const lines = String(content || '').split('\n')
  const blocks = []
  let listItems = []

  const flushList = (key) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${key}`} className="list-disc pl-5 space-y-1 my-1.5">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineTokens(item, `li-${key}-${idx}`)}
            </li>
          ))}
        </ul>
      )
      listItems = []
    }
  }

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trimEnd()
    if (/^[-*]\s+/.test(line.trim())) {
      listItems.push(line.trim().replace(/^[-*]\s+/, ''))
    } else {
      flushList(idx)
      if (line.trim() !== '') {
        blocks.push(
          <p key={`p-${idx}`} className="leading-relaxed my-1">
            {renderInlineTokens(line, `p-${idx}`)}
          </p>
        )
      }
    }
  })
  flushList('end')

  return <div className="text-xs sm:text-[13px] text-ink-primary space-y-1">{blocks}</div>
}

export default function OncoAssistantPage() {
  const user = useSelector(selectUser)
  const { avatarSrc, hasValidImage, handleImageError } = useAvatarSource(user?.photo_url)
  const userInitial = getAvatarInitial(user)

  // Temporary in-memory chat state only (never persisted; clears on logout/unmount)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [patientContext, setPatientContext] = useState(null) // { id, label }
  const [backendStatus, setBackendStatus] = useState({
    checked: false,
    online: false,
    llm_enabled: false,
    model: 'gpt-6-luna',
  })

  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)

  const checkStatus = async () => {
    try {
      const res = await assistantService.getStatus()
      setBackendStatus({
        checked: true,
        online: Boolean(res.data?.online),
        llm_enabled: Boolean(res.data?.llm_enabled),
        model: res.data?.model || 'gpt-6-luna',
      })
    } catch {
      setBackendStatus((prev) => ({
        ...prev,
        checked: true,
        online: false,
      }))
    }
  }

  useEffect(() => {
    checkStatus()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  const submitQuestion = async (rawText, overrideContextId = undefined) => {
    const text = String(rawText || '').trim()
    if (!text || sending) return

    const activeCtxId =
      overrideContextId !== undefined ? overrideContextId : patientContext?.id || null

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setSending(true)

    try {
      const res = await assistantService.sendMessage(text, activeCtxId)
      const data = res.data

      if (data.patient_context_id && data.patient_context_label) {
        setPatientContext({
          id: data.patient_context_id,
          label: data.patient_context_label,
        })
      }

      const assistantMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.answer,
        intent: data.intent,
        candidates: data.candidates || [],
        aiMode: data.ai_mode,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }
      setMessages((prev) => [...prev, assistantMsg])
      setBackendStatus((prev) => ({ ...prev, checked: true, online: true }))
    } catch (err) {
      const status = err?.response?.status
      const detail =
        err?.response?.data?.detail ||
        'Unable to reach Onco Assistant right now. Please verify the backend service and try again.'

      if (!err?.response) {
        setBackendStatus((prev) => ({ ...prev, checked: true, online: false }))
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          isError: true,
          content: status === 403 ? `Access Denied: ${detail}` : detail,
          retryQuestion: status && status >= 500 ? text : !status ? text : null,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ])
    } finally {
      setSending(false)
      textareaRef.current?.focus()
    }
  }

  const handleClearChat = () => {
    setMessages([])
    setPatientContext(null)
    setInput('')
  }

  const handleSelectCandidate = (cand) => {
    setPatientContext({
      id: cand.id,
      label: `${cand.full_name} (${cand.patient_code})`,
    })
    submitQuestion(`Show patient profile for ${cand.patient_code}`, cand.id)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submitQuestion(input)
    }
  }

  const statusPill = !backendStatus.checked
    ? { dot: 'bg-amber-400 animate-pulse', label: 'Checking service…', cls: 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/25' }
    : backendStatus.online
    ? {
        dot: 'bg-emerald-500 animate-pulse',
        label: backendStatus.llm_enabled ? `Online · ${backendStatus.model}` : 'Online · Local Clinical Parser',
        cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
      }
    : {
        dot: 'bg-rose-500',
        label: 'Service Offline',
        cls: 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/25',
      }

  return (
    <div className="onco-assist-root">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="onco-assist-header">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-navy to-brand-blue text-white flex items-center justify-center shadow-sm shrink-0">
              <RiRobot2Line size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-ink-primary tracking-tight">
                  Onco Assistant
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${statusPill.cls}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusPill.dot}`} />
                  {statusPill.label}
                </span>
              </div>
              <p className="text-xs text-ink-secondary mt-0.5">
                AI-powered patient record intelligence · Read-only MySQL clinical retrieval
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {patientContext && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-brand-blue/10 text-brand-blue dark:text-sky-300 border border-brand-blue/25">
                <span>Context: {patientContext.label}</span>
                <button
                  type="button"
                  onClick={() => setPatientContext(null)}
                  className="hover:text-ink-primary cursor-pointer"
                  title="Clear patient context"
                  aria-label="Clear patient context"
                >
                  <RiCloseLine size={14} />
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-card hover:bg-surface-hover text-ink-primary border border-surface-border transition-colors cursor-pointer"
            >
              <RiAddLine size={15} />
              <span>New Chat</span>
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-card hover:bg-rose-500/10 text-ink-secondary hover:text-rose-600 border border-surface-border transition-colors cursor-pointer"
                title="Clear conversation"
              >
                <RiDeleteBin6Line size={14} />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ── Main Chat Workspace ────────────────────────────────────────────── */}
      <section className="onco-assist-shell">
        {/* Scrollable Message Area */}
        <div className="onco-assist-messages">
          {messages.length === 0 ? (
            <div className="max-w-3xl mx-auto py-4 sm:py-8 space-y-6">
              <div className="text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-brand-navy via-brand-blue to-cyan-500 text-white flex items-center justify-center mx-auto shadow-md">
                  <RiRobot2Line size={24} />
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-ink-primary">
                  Hello! Welcome to Onco Assistant.
                </h2>
                <p className="text-xs sm:text-sm text-ink-secondary max-w-xl mx-auto leading-relaxed">
                  I can help you retrieve and understand patient information from your authorized Onco Sphere records.
                </p>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-base border border-surface-border text-[11px] font-medium text-ink-secondary">
                  <RiShieldCheckLine size={13} className="text-emerald-500" />
                  <span>Role-verified · Read-only database retrieval · Supports English, Hindi &amp; Hinglish</span>
                </div>
              </div>

              {/* Four Suggested Question Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUGGESTED_QUESTIONS.map((card) => {
                  const CardIcon = card.icon
                  return (
                    <button
                      key={card.title}
                      type="button"
                      onClick={() => submitQuestion(card.question)}
                      className="onco-assist-prompt-card group"
                    >
                      <div className="flex items-start gap-3">
                        <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${card.tone}`}>
                          <CardIcon size={17} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-ink-primary group-hover:text-brand-blue dark:group-hover:text-sky-400 transition-colors">
                            {card.title}
                          </p>
                          <p className="text-[11px] text-ink-secondary mt-0.5 leading-snug">
                            {card.subtitle}
                          </p>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === 'user'
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          msg.isError
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                            : 'bg-gradient-to-br from-brand-navy to-brand-blue text-white shadow-xs'
                        }`}
                      >
                        {msg.isError ? <RiErrorWarningLine size={16} /> : <RiRobot2Line size={16} />}
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'bg-brand-blue text-white rounded-tr-sm shadow-xs'
                          : msg.isError
                          ? 'bg-rose-500/10 border border-rose-500/25 text-ink-primary rounded-tl-sm'
                          : 'bg-surface-base border border-surface-border text-ink-primary rounded-tl-sm'
                      }`}
                    >
                      {isUser ? (
                        <p className="text-xs sm:text-[13px] whitespace-pre-wrap leading-relaxed">
                          {msg.content}
                        </p>
                      ) : (
                        <>
                          <SafeMarkdown content={msg.content} />

                          {/* Disambiguation Candidate Buttons */}
                          {msg.candidates?.length > 0 && (
                            <div className="mt-3 pt-2.5 border-t border-surface-border/70 flex flex-wrap gap-2">
                              {msg.candidates.map((cand) => (
                                <button
                                  key={cand.id}
                                  type="button"
                                  onClick={() => handleSelectCandidate(cand)}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-surface-card hover:bg-brand-blue hover:text-white text-brand-blue dark:text-sky-300 border border-brand-blue/25 transition-colors cursor-pointer"
                                >
                                  {cand.full_name} ({cand.patient_code})
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Safe Retry Button on Transient Failure */}
                          {msg.retryQuestion && (
                            <button
                              type="button"
                              onClick={() => submitQuestion(msg.retryQuestion)}
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-blue dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              <RiRefreshLine size={13} />
                              <span>Retry</span>
                            </button>
                          )}
                        </>
                      )}

                      <div
                        className={`mt-1.5 text-[10px] ${
                          isUser ? 'text-sky-100/80 text-right' : 'text-ink-disabled'
                        }`}
                      >
                        {msg.timestamp}
                      </div>
                    </div>

                    {isUser && (
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-navy to-brand-blue text-white text-xs font-extrabold flex items-center justify-center overflow-hidden shrink-0 mt-0.5 border border-brand-blue/30">
                        {hasValidImage ? (
                          <img
                            src={avatarSrc}
                            alt={userInitial}
                            onError={handleImageError}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{userInitial}</span>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Typing / Loading Indicator */}
              {sending && (
                <div className="flex items-start gap-3 justify-start">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-brand-navy to-brand-blue text-white flex items-center justify-center shrink-0">
                    <RiRobot2Line size={16} />
                  </div>
                  <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-surface-base border border-surface-border flex items-center gap-2 text-xs text-ink-secondary">
                    <span className="w-2 h-2 rounded-full bg-brand-blue animate-bounce" />
                    <span className="w-2 h-2 rounded-full bg-brand-blue animate-bounce [animation-delay:120ms]" />
                    <span className="w-2 h-2 rounded-full bg-brand-blue animate-bounce [animation-delay:240ms]" />
                    <span className="ml-1">Querying authorized Onco Sphere records…</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Input Bar */}
        <div className="onco-assist-input-bar">
          {patientContext && (
            <div className="md:hidden mb-2 flex items-center justify-between px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-brand-blue/10 text-brand-blue dark:text-sky-300 border border-brand-blue/25">
              <span className="truncate">Context: {patientContext.label}</span>
              <button
                type="button"
                onClick={() => setPatientContext(null)}
                className="ml-2 shrink-0 cursor-pointer"
                aria-label="Clear patient context"
              >
                <RiCloseLine size={14} />
              </button>
            </div>
          )}

          <div className="max-w-4xl mx-auto flex items-end gap-2.5">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about patient records..."
              disabled={sending}
              maxLength={600}
              className="flex-1 min-h-[42px] max-h-32 resize-none rounded-xl bg-surface-card border border-surface-border px-3.5 py-2.5 text-xs sm:text-sm text-ink-primary placeholder:text-ink-disabled focus:outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15"
            />
            <button
              type="button"
              onClick={() => submitQuestion(input)}
              disabled={!input.trim() || sending}
              className="h-[42px] px-4 rounded-xl bg-brand-blue hover:bg-brand-blue-dark disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 cursor-pointer"
            >
              <RiSendPlane2Fill size={16} />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <p className="max-w-4xl mx-auto mt-1.5 text-[10px] text-ink-disabled">
            Press <kbd className="font-mono">Enter</kbd> to send · <kbd className="font-mono">Shift + Enter</kbd> for a new line · Read-only access
          </p>
        </div>
      </section>
    </div>
  )
}
