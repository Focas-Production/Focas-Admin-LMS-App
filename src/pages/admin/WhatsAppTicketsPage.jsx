// WhatsApp Tickets — support tickets the AI in wacrm (wa.focasedu.online)
// opens from students' WhatsApp messages: High / Medium / Low, with an AI
// summary. Only real requests become tickets (greetings / "ok" are skipped).
// wacrm pushes every change here; changing status or priority here is sent to
// wacrm first, so both stay the same. Replying happens in wacrm ("Open chat").
// Data: /api/admin/whatsapp-tickets (server/routes/whatsappTickets.js).
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../api'

const selectCls = 'text-xs px-2 py-1.5 bg-white border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400'
const PAGE_SIZE = 50
const REFRESH_MS = 60_000

const PRIORITY = {
  high:   { label: 'High',   chip: 'bg-rose-50 text-rose-700 border-rose-200' },
  medium: { label: 'Medium', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  low:    { label: 'Low',    chip: 'bg-gray-100 text-gray-600 border-gray-200' },
}
const STATUS_LABEL = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' }
const STATUS_TABS = [
  { key: 'active', label: 'Open' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'all', label: 'All' },
]

const fmtWhen = (d) => (d
  ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
  : '—')

function timeAgo(d) {
  if (!d) return ''
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000)
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hr ago`
  return `${Math.round(h / 24)} d ago`
}

export default function WhatsAppTicketsPage() {
  const [status, setStatus] = useState('active')
  const [priority, setPriority] = useState('all')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [config, setConfig] = useState(null)
  const [syncing, setSyncing] = useState(false)
  const [notice, setNotice] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [openNotes, setOpenNotes] = useState(() => new Set())

  const load = useCallback(async () => {
    const params = new URLSearchParams({ status, page: String(page), limit: String(PAGE_SIZE) })
    if (priority !== 'all') params.set('priority', priority)
    if (q) params.set('q', q)
    try {
      const res = await apiFetch(`/api/admin/whatsapp-tickets?${params}`)
      setData(res)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [status, priority, q, page])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-change, same as the other admin pages
  useEffect(() => { load() }, [load])

  // wacrm pushes changes to the server; refresh the list now and then so new
  // tickets show without a reload.
  useEffect(() => {
    const t = setInterval(load, REFRESH_MS)
    return () => clearInterval(t)
  }, [load])

  useEffect(() => {
    apiFetch('/api/admin/whatsapp-tickets/config').then(setConfig).catch(() => setConfig(null))
  }, [])

  // Debounced search.
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1) }, 350)
    return () => clearTimeout(t)
  }, [search])

  function flash(msg) {
    setNotice(msg)
    setTimeout(() => setNotice(''), 4000)
  }

  async function syncNow() {
    setSyncing(true)
    try {
      const c = await apiFetch('/api/admin/whatsapp-tickets/sync', { method: 'POST' })
      flash(`Synced from wacrm — ${c.saved} ticket${c.saved === 1 ? '' : 's'} updated`)
      load()
    } catch (err) {
      flash(`Sync failed: ${err.message}`)
    } finally {
      setSyncing(false)
    }
  }

  async function update(ticket, patch) {
    setSavingId(ticket._id)
    try {
      await apiFetch(`/api/admin/whatsapp-tickets/${ticket._id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      })
      await load()
    } catch (err) {
      flash(err.message)
      await load()
    } finally {
      setSavingId(null)
    }
  }

  function toggleNotes(id) {
    setOpenNotes((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const counts = data?.counts || { all: 0, high: 0, medium: 0, low: 0 }
  const statusCounts = data?.statusCounts || null
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">WhatsApp Tickets</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Student WhatsApp messages sorted by AI into High / Medium / Low. Only real requests become tickets.
            Status changes here update wacrm too; reply to the student in wacrm.
          </p>
        </div>
        <button type="button" onClick={syncNow} disabled={syncing}
          className="text-sm px-3 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50">
          {syncing ? 'Syncing…' : 'Sync now'}
        </button>
      </div>

      {config && (!config.apiConfigured || !config.webhookConfigured) && (
        <div className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2 space-y-0.5">
          {!config.apiConfigured && <p>wacrm API not set: add <code>WACRM_TICKETS_API_KEY</code> (scopes tickets:read, tickets:write) to the server .env — status changes and sync won&apos;t work until then.</p>}
          {!config.webhookConfigured && <p>Webhook secret not set: add <code>WACRM_TICKET_WEBHOOK_SECRET</code> — until then new tickets only arrive with the 5-minute sync.</p>}
        </div>
      )}

      {notice && (
        <div className="text-sm rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 px-3 py-2">{notice}</div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((s) => (
          <button key={s.key} type="button" onClick={() => { setStatus(s.key); setPage(1) }}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${status === s.key
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'bg-white border-gray-200 text-gray-600 hover:border-indigo-300 hover:text-indigo-600'}`}>
            {s.label}{statusCounts ? ` (${statusCounts[s.key] ?? 0})` : ''}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-gray-200" />
        {['all', 'high', 'medium', 'low'].map((p) => (
          <button key={p} type="button" onClick={() => { setPriority(p); setPage(1) }}
            className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${priority === p
              ? (p === 'all' ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : PRIORITY[p].chip)
              : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300'}`}>
            {p === 'all' ? 'All' : PRIORITY[p].label} ({counts[p] ?? 0})
          </button>
        ))}
        <input value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, phone, message…"
          className="ml-auto text-sm px-3 py-2 w-64 bg-white border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
      </div>

      {error ? (
        <div className="text-sm text-rose-600">{error} <button className="underline ml-2" onClick={load}>Retry</button></div>
      ) : !data ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
        </div>
      ) : data.tickets.length === 0 ? (
        <div className="text-center py-16 rounded-xl border border-dashed border-gray-200 bg-white">
          <p className="text-sm font-medium text-gray-700">No tickets here</p>
          <p className="text-xs text-gray-400 mt-1">New student requests on WhatsApp will show up automatically.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
          {data.tickets.map((t) => (
            <div key={t._id} className="p-4 space-y-3">
            <div className={`flex flex-col md:flex-row md:items-start gap-3 ${savingId === t._id ? 'opacity-60' : ''}`}>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full border ${PRIORITY[t.priority]?.chip || PRIORITY.medium.chip}`}>
                    {PRIORITY[t.priority]?.label || t.priority}
                  </span>
                  <span className="font-medium text-gray-900">{t.contactName || t.contactPhone || 'Unknown'}</span>
                  {t.contactName && t.contactPhone && <span className="text-xs text-gray-400">{t.contactPhone}</span>}
                  {t.student && (
                    <Link to={`/admin/users/${t.student._id}/progress`}
                      className="text-[11px] px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100">
                      LMS student{t.student.name ? `: ${t.student.name}` : ''}
                    </Link>
                  )}
                  {t.category && <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-600 capitalize">{t.category}</span>}
                  {t.alertSentAt && <span className="text-[11px] text-emerald-600" title={`Alert sent ${fmtWhen(t.alertSentAt)}`}>● Alert sent</span>}
                  {!t.alertSentAt && t.alertError && <span className="text-[11px] text-rose-600" title={t.alertError}>● Alert failed</span>}
                </div>
                {t.summary && <p className="text-sm text-gray-800">{t.summary}</p>}
                {t.lastMessageText && <p className="text-sm text-gray-500 line-clamp-2">“{t.lastMessageText}”</p>}
                <p className="text-xs text-gray-400" title={fmtWhen(t.lastMessageAt)}>
                  {timeAgo(t.lastMessageAt)} · {t.messageCount} message{t.messageCount === 1 ? '' : 's'}
                  {t.reason ? ` · ${t.reason}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select aria-label="Priority" className={selectCls} value={t.priority} disabled={savingId === t._id}
                  onChange={(e) => update(t, { priority: e.target.value })}>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <select aria-label="Status" className={selectCls} value={t.status} disabled={savingId === t._id}
                  onChange={(e) => update(t, { status: e.target.value })}>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {t.crmUrl && (
                  <a href={t.crmUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:border-indigo-300 hover:text-indigo-600 whitespace-nowrap">
                    Open chat ↗
                  </a>
                )}
                <button type="button" onClick={() => toggleNotes(t._id)}
                  className={`text-xs px-3 py-1.5 rounded-lg border whitespace-nowrap ${openNotes.has(t._id)
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'border-gray-200 text-gray-700 hover:border-indigo-300 hover:text-indigo-600'}`}>
                  Notes{t.notes?.length ? ` (${t.notes.length})` : ''}
                </button>
              </div>
            </div>
            {openNotes.has(t._id) && (
              <TicketNotes ticket={t} onSaved={load} onError={flash} />
            )}
            </div>
          ))}
        </div>
      )}

      {data && totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white disabled:opacity-40">Prev</button>
          <span className="text-gray-500">Page {page} of {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  )
}

const MAX_NOTE = 2000

// Internal staff notes for one ticket — shared with wacrm, never sent to the
// student. Notes written here can be deleted here; wacrm notes only in wacrm.
function TicketNotes({ ticket, onSaved, onError }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const notes = ticket.notes || []

  async function add() {
    const body = text.trim()
    if (!body) return
    setSaving(true)
    try {
      await apiFetch(`/api/admin/whatsapp-tickets/${ticket._id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ text: body }),
      })
      setText('')
      await onSaved()
    } catch (err) {
      onError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(note) {
    if (!window.confirm('Delete this note?')) return
    setDeleting(note.crmNoteId)
    try {
      await apiFetch(`/api/admin/whatsapp-tickets/${ticket._id}/notes/${encodeURIComponent(note.crmNoteId)}`, { method: 'DELETE' })
      await onSaved()
    } catch (err) {
      onError(err.message)
    } finally {
      setDeleting(null)
    }
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-2">
      <p className="text-[11px] text-gray-400">
        Internal notes — shared with wacrm, only your team sees them. The student never receives these.
      </p>
      {notes.length === 0 ? (
        <p className="text-xs text-gray-400 italic">No notes yet.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((n) => (
            <li key={n.crmNoteId} className="rounded-md border border-gray-200 bg-white p-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{n.body}</p>
                {n.source === 'lms' && (
                  <button type="button" onClick={() => remove(n)} disabled={deleting === n.crmNoteId}
                    className="text-[11px] text-gray-400 hover:text-rose-600 disabled:opacity-50 shrink-0">
                    {deleting === n.crmNoteId ? 'Deleting…' : 'Delete'}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                {n.authorName || 'Unknown'} · {n.source === 'lms' ? 'LMS' : 'wacrm'} · {fmtWhen(n.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1.5">
        <textarea rows={2} maxLength={MAX_NOTE} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add() }}
          placeholder="Add a note, e.g. Called the student, payment link sent at 3pm."
          className="w-full text-sm px-3 py-2 bg-white border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-gray-400">Ctrl+Enter to save · {text.length}/{MAX_NOTE}</span>
          <button type="button" onClick={add} disabled={saving || !text.trim()}
            className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
            {saving ? 'Saving…' : 'Add note'}
          </button>
        </div>
      </div>
    </div>
  )
}
