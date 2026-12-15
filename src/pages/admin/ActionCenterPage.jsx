import { useState, useEffect, useCallback } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { apiFetch } from '../../api'

// Admin home screen — "what needs my attention today", not another spreadsheet.
// Every number is a count of things someone has to act on; a click opens the
// students / papers / classes behind it in a side panel.

// ── Helpers ──────────────────────────────────────────────────────────────────

function ago(d) {
  if (!d) return ''
  const ms = Date.now() - new Date(d).getTime()
  const future = ms < 0
  const m = Math.round(Math.abs(ms) / 60000)
  const txt = m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`
  return future ? `in ${txt}` : `${txt} ago`
}

const timeOf = d => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

const TONE = {
  good:  { bar: 'bg-emerald-500', text: 'text-emerald-700' },
  watch: { bar: 'bg-amber-500',   text: 'text-amber-700' },
  bad:   { bar: 'bg-red-500',     text: 'text-red-700' },
  none:  { bar: 'bg-gray-300',    text: 'text-gray-400' },
}

// Scenario chips (one per kind of problem inside a card).
const CHIP = {
  bad:   'bg-red-50 text-red-700 ring-red-200',
  watch: 'bg-amber-50 text-amber-800 ring-amber-200',
  none:  'bg-gray-50 text-gray-600 ring-gray-200',
}

const QUICK_VIEWS = [
  { to: '/admin/users',            label: 'Students' },
  { to: '/admin/live-classes',     label: 'Schedule' },
  { to: '/admin/test-series',      label: 'Tests' },
  { to: '/admin/chapter-progress', label: 'Chapter Progress' },
  { to: '/admin/class-feedback',   label: 'Class Feedback' },
  { to: '/admin/whatsapp-tickets', label: 'WhatsApp Tickets' },
  { to: '/admin/purchases',        label: 'Payments' },
  { to: '/admin/sales',            label: 'Sales' },
  { to: '/admin/products',         label: 'Products' },
  { to: '/admin/content',          label: 'Content' },
]

function SectionTitle({ children, className = 'text-gray-500' }) {
  return <h2 className={`text-xs font-bold uppercase tracking-wide mb-2.5 ${className}`}>{children}</h2>
}

// ── Today strip ──────────────────────────────────────────────────────────────

function TodayTile({ value, label, alert, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick}
      className={`bg-white rounded-2xl px-4 py-3.5 shadow-sm text-left ${onClick ? 'hover:ring-2 hover:ring-indigo-200 transition' : ''}`}>
      <p className={`text-2xl font-bold ${alert ? 'text-red-600' : 'text-gray-900'}`}>{value ?? '—'}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </Tag>
  )
}

// ── Action queue card ────────────────────────────────────────────────────────

function QueueCard({ card, onOpen }) {
  const clear = card.count === 0
  const scenarios = card.scenarios || []
  return (
    <div role="button" tabIndex={0} title={card.hint}
      onClick={() => onOpen(card.key)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(card.key) } }}
      className={`group bg-white rounded-2xl p-4 shadow-sm border-2 text-left transition hover:shadow-md cursor-pointer ${
        clear ? 'border-transparent' : 'border-red-200 hover:border-red-400'
      }`}>
      <div className="flex items-start justify-between gap-2">
        <p className={`text-3xl font-bold leading-none ${clear ? 'text-emerald-600' : 'text-red-600'}`}>
          {clear ? '✓' : card.count}
        </p>
        <span className="text-gray-300 group-hover:text-gray-500 text-lg leading-none">→</span>
      </div>
      <p className="text-sm font-semibold text-gray-900 mt-2">{card.title}</p>
      {clear || !scenarios.length ? (
        <p className="text-xs text-gray-400 mt-1 leading-snug">{clear ? 'Nothing waiting' : card.hint}</p>
      ) : (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {scenarios.map(sc => (
            <button key={sc.key}
              onClick={e => { e.stopPropagation(); onOpen(card.key, sc.key) }}
              className={`text-[11px] font-medium px-2 py-0.5 rounded-full ring-1 hover:brightness-95 ${CHIP[sc.tone] || CHIP.none}`}>
              {sc.label} · {sc.count}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Hide ("X") a row ─────────────────────────────────────────────────────────

const HIDE_FOR = [
  { days: 0,  label: 'Until I restore it' },
  { days: 7,  label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
]

const dateOf = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

function DismissBox({ busy, onCancel, onSave }) {
  const [note, setNote] = useState('')
  const [days, setDays] = useState(0)
  return (
    <div className="mt-2.5 rounded-lg border border-gray-200 bg-gray-50 p-2.5">
      <p className="text-xs font-medium text-gray-700 mb-1.5">Remove from this list</p>
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={1000} autoFocus
        placeholder="Why? e.g. uses a different number, left the course, on leave (optional)"
        className="w-full text-sm rounded-lg border border-gray-200 bg-white px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
      <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5">
        <label className="text-xs text-gray-500 flex items-center gap-1.5">
          Hide
          <select value={days} onChange={e => setDays(Number(e.target.value))}
            className="text-xs rounded-md border border-gray-200 bg-white px-1.5 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-500">
            {HIDE_FOR.map(h => <option key={h.days} value={h.days}>{h.label}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <button disabled={busy} onClick={onCancel}
            className="text-xs font-medium px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50">Cancel</button>
          <button disabled={busy} onClick={() => onSave(note.trim(), days)}
            className="text-xs font-medium px-2.5 py-1 rounded-lg bg-gray-800 text-white hover:bg-gray-900 disabled:opacity-50">
            {busy ? 'Saving…' : 'Remove'}
          </button>
        </div>
      </div>
    </div>
  )
}

// One hidden row: who, why it was on the list, the admin's note (editable), restore.
function HiddenRow({ row, showCard, onRestored, onError }) {
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(row.note || '')
  const [savedNote, setSavedNote] = useState(row.note || '')
  const live = row.status === 'hidden'

  async function restore() {
    setBusy(true)
    try {
      await apiFetch(`/api/admin/action-center/dismissed/${row.id}/restore`, { method: 'POST' })
      onRestored(row)
    } catch (e) { onError(e.message) } finally { setBusy(false) }
  }
  async function saveNote() {
    setBusy(true)
    try {
      await apiFetch(`/api/admin/action-center/dismissed/${row.id}`, { method: 'PATCH', body: JSON.stringify({ note: note.trim() }) })
      setSavedNote(note.trim()); setEditing(false)
    } catch (e) { onError(e.message) } finally { setBusy(false) }
  }

  return (
    <li className="px-5 py-3.5 border-b border-gray-100">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 truncate">
            {row.name || '—'}
            {row.phone && <span className="ml-2 text-xs font-normal text-gray-400">{row.phone}</span>}
            {!live && (
              <span className="ml-2 text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">
                {row.status === 'restored' ? 'restored' : 'expired'}
              </span>
            )}
          </p>
          {showCard && <p className="text-[11px] font-medium text-indigo-600 mt-0.5">{row.cardTitle}</p>}
          {(row.reasons || []).length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {row.reasons.map(r => (
                <span key={r} className="text-[11px] font-medium px-1.5 py-0.5 rounded ring-1 bg-gray-50 text-gray-600 ring-gray-200">{r}</span>
              ))}
            </div>
          )}
          {row.title && <p className="text-sm text-gray-700 mt-0.5">{row.title}</p>}
          {!editing && (
            <p className={`text-sm mt-1 px-3 py-1.5 rounded border-l-2 whitespace-pre-wrap break-words ${
              savedNote ? 'bg-gray-50 border-indigo-300 text-gray-800' : 'border-gray-200 text-gray-400 italic'}`}>
              {savedNote || 'No note'}
            </p>
          )}
          {editing && (
            <div className="mt-1">
              <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={1000} autoFocus
                className="w-full text-sm rounded-lg border border-gray-200 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
              <div className="flex justify-end gap-2 mt-1">
                <button disabled={busy} onClick={() => { setEditing(false); setNote(savedNote) }}
                  className="text-xs font-medium px-2.5 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Cancel</button>
                <button disabled={busy} onClick={saveNote}
                  className="text-xs font-medium px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
                  {busy ? 'Saving…' : 'Save note'}
                </button>
              </div>
            </div>
          )}
          <p className="text-[11px] text-gray-400 mt-1">
            Removed by {row.dismissedBy?.name || 'admin'} · {ago(row.dismissedAt)}
            {' · '}{row.until ? `${live ? 'comes back' : 'came back'} ${dateOf(row.until)}` : 'until restored'}
            {row.restoredAt && ` · restored by ${row.restoredBy?.name || 'admin'} ${ago(row.restoredAt)}`}
          </p>
        </div>
        {live && (
          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
            <button disabled={busy} onClick={restore}
              className="text-xs font-medium px-2.5 py-1 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">
              {busy ? 'Saving…' : 'Restore'}
            </button>
            {!editing && (
              <button disabled={busy} onClick={() => setEditing(true)}
                className="text-xs font-medium text-gray-500 hover:text-gray-800">Edit note</button>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

// The hidden rows of one card (listKey) or of every card (no listKey).
function HiddenList({ listKey, showCard, history = false, q = '', onRestored }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    const params = new URLSearchParams()
    if (listKey) params.set('listKey', listKey)
    if (history) params.set('history', '1')
    if (q.trim()) params.set('q', q.trim())
    const timer = setTimeout(() => {
      apiFetch(`/api/admin/action-center/dismissed?${params}`)
        .then(d => { if (alive) { setRows(d.items || []); setError('') } })
        .catch(e => { if (alive) setError(e.message) })
    }, q ? 250 : 0)
    return () => { alive = false; clearTimeout(timer) }
  }, [listKey, history, q])

  return (
    <>
      {error && <p className="mx-5 mt-3 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
      {!rows && !error && (
        <div className="p-5 space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-14 bg-gray-50 rounded-xl animate-pulse" />)}
        </div>
      )}
      {rows && rows.length === 0 && (
        <p className="px-5 py-12 text-center text-sm text-gray-400">{q ? `No match for “${q}”.` : 'Nothing removed.'}</p>
      )}
      <ul>
        {(rows || []).map(r => (
          <HiddenRow key={r.id} row={r} showCard={showCard} onError={setError}
            onRestored={row => {
              setRows(list => history
                ? list.map(x => x.id === row.id ? { ...x, status: 'restored', restoredAt: new Date().toISOString() } : x)
                : list.filter(x => x.id !== row.id))
              onRestored?.(row)
            }} />
        ))}
      </ul>
    </>
  )
}

// Every removed row across all cards — opened from the page header.
function HiddenDrawer({ onClose, onChanged }) {
  const [q, setQ] = useState('')
  const [history, setHistory] = useState(false)
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className="relative w-full max-w-xl h-full bg-white shadow-xl flex flex-col">
        <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold text-gray-900">Removed items</h3>
            <p className="text-xs text-gray-400 mt-0.5">Rows an admin removed from the Action Center, with their notes. Restore puts one back.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700 text-xl leading-none px-1">×</button>
        </div>
        <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center gap-3">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, phone, note, admin…"
            className="flex-1 min-w-0 text-sm rounded-lg border border-gray-200 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <label className="text-xs text-gray-500 flex items-center gap-1.5 whitespace-nowrap">
            <input type="checkbox" checked={history} onChange={e => setHistory(e.target.checked)} />
            Include restored / expired
          </label>
        </div>
        <div className="flex-1 overflow-y-auto">
          <HiddenList showCard history={history} q={q} onRestored={onChanged} />
        </div>
      </aside>
    </div>
  )
}

// ── Drill-down drawer ────────────────────────────────────────────────────────

// Class strength date filter — IST calendar days as 'YYYY-MM-DD'.
const IST_MS = 330 * 60000
const istToday = () => new Date(Date.now() + IST_MS).toISOString().slice(0, 10)
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const monthRange = (offset) => {
  const [y, m] = istToday().split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + offset, 1))
  const last = new Date(Date.UTC(y, m + offset, 0))
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) }
}
const MAX_RANGE_DAYS = 92
const dayCount = (from, to) => Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) + 1
const fmtDay = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

// range null = the card itself (7 days back + 7 ahead, only slots over the limit).
function ClassCostFilter({ range, onChange, summary, loading }) {
  const [from, setFrom] = useState(range?.from || addDays(istToday(), -7))
  const [to, setTo] = useState(range?.to || addDays(istToday(), 7))
  const [all, setAll] = useState(!!range?.all)
  const [err, setErr] = useState('')
  const apply = (next) => {
    if (next.from > next.to) return setErr('From must be on or before To')
    if (dayCount(next.from, next.to) > MAX_RANGE_DAYS) return setErr(`Pick at most ${MAX_RANGE_DAYS} days at a time`)
    setErr(''); setFrom(next.from); setTo(next.to); onChange(next)
  }
  const preset = (r) => apply({ ...r, all })
  const isCard = !range
  const PRESETS = [
    { label: 'This month', ...monthRange(0) },
    { label: 'Last month', ...monthRange(-1) },
    { label: 'Next month', ...monthRange(1) },
  ]
  const chip = (active) => `text-xs font-medium px-2.5 py-1 rounded-full ring-1 transition-colors ${
    active ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-gray-600 ring-gray-200 hover:bg-gray-50'}`
  return (
    <div className="px-5 py-3 border-b border-gray-100 space-y-2 bg-gray-50/60">
      <div className="flex flex-wrap items-center gap-1.5">
        <button onClick={() => { setErr(''); setAll(false); setFrom(addDays(istToday(), -7)); setTo(addDays(istToday(), 7)); onChange(null) }}
          className={chip(isCard)}>Last 7 + next 7 days</button>
        {PRESETS.map(p => (
          <button key={p.label} onClick={() => preset(p)}
            className={chip(!isCard && range.from === p.from && range.to === p.to)}>{p.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
        <label className="flex items-center gap-1">From
          <input type="date" value={from} max={to} onChange={e => e.target.value && apply({ from: e.target.value, to, all })}
            className="rounded-md border border-gray-200 bg-white px-1.5 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </label>
        <label className="flex items-center gap-1">To
          <input type="date" value={to} min={from} onChange={e => e.target.value && apply({ from, to: e.target.value, all })}
            className="rounded-md border border-gray-200 bg-white px-1.5 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </label>
        <label className="flex items-center gap-1.5 ml-1">
          <input type="checkbox" checked={all} onChange={e => { setAll(e.target.checked); apply({ from, to, all: e.target.checked }) }} />
          Include slots within limit
        </label>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {!isCard && summary && (
        <p className={`text-xs text-gray-700 ${loading ? 'opacity-50' : ''}`}>
          <b>{fmtDay(range.from)} – {fmtDay(range.to)}</b> · {summary.slots} slot{summary.slots === 1 ? '' : 's'}
          {range.all && <> · <span className="text-red-600 font-medium">{summary.overLimit} over limit</span></>}
          {' '}· <span title="Each student counted once per session they are booked into">{summary.students} student seats</span> · mentor cost <b>{rupees(summary.mentorCost)}</b>
          {' '}· <b>{summary.perStudent == null ? '—' : rupees(summary.perStudent)}</b> per student
          {summary.emptySeatsCost > 0 && <> · empty seats {rupees(summary.emptySeatsCost)}</>}
        </p>
      )}
      {isCard && <p className="text-[11px] text-gray-400">Showing the card: slots over the limit, 7 days back and 7 ahead. Pick dates to see any period.</p>}
    </div>
  )
}

const rupees = v => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

// Class strength rows: what the slot costs per student vs the limit, and how
// full each track of the room is.
function CostBreakdown({ cost, tracks = [], within = false }) {
  const perTrack = cost.perTrack || 10
  return (
    <div className="mt-1.5 rounded-lg bg-gray-50 px-3 py-2 text-xs">
      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-gray-600">
        <span>Per student <b className={within ? 'text-emerald-700' : 'text-red-600'}>{cost.perStudent == null ? '—' : rupees(cost.perStudent)}</b></span>
        <span>Limit <b className="text-gray-800">{rupees(cost.limit)}</b></span>
        <span>Mentor cost <b className="text-gray-800">{rupees(cost.total)}</b> ({cost.hours} h × {rupees(cost.rate)})</span>
        {cost.extra > 0 && <span>Empty seats cost <b className="text-gray-800">{rupees(cost.extra)}</b></span>}
      </div>
      {tracks.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {tracks.map(tr => (
            <span key={tr.key} title={tr.subjects?.join(', ') || ''}
              className={`px-1.5 py-0.5 rounded ring-1 ${!tr.booked ? 'bg-white text-gray-400 ring-gray-200'
                : tr.students < perTrack ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}>
              {tr.label}: {tr.booked ? `${tr.students}/${perTrack}` : 'not booked'}
              {tr.subjects?.length > 0 && <span className="text-gray-500"> · {tr.subjects.join(', ')}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function ItemRow({ item, busy, onAction, onDismiss, onOpenLink, scenarioByKey, canDismiss = true }) {
  const chips = (item.tags || []).map(t => scenarioByKey[t]).filter(Boolean)
  // "Mark reviewed" opens a short note box first — what was done about it.
  const [noting, setNoting] = useState(false)
  const [note, setNote] = useState('')
  const [dismissing, setDismissing] = useState(false)
  return (
    <li className="px-5 py-3.5 border-b border-gray-100">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 truncate">
            {item.name}
            {item.phone && <span className="ml-2 text-xs font-normal text-gray-400">{item.phone}</span>}
          </p>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {chips.map(c => (
                <span key={c.key} className={`text-[11px] font-medium px-1.5 py-0.5 rounded ring-1 ${CHIP[c.tone] || CHIP.none}`}>{c.label}</span>
              ))}
            </div>
          )}
          <p className="text-sm text-gray-700 mt-0.5">{item.title}</p>
          {item.comment && (
            <p className="text-sm text-gray-800 mt-1 px-3 py-1.5 bg-gray-50 border-l-2 border-amber-300 rounded whitespace-pre-wrap break-words">
              “{item.comment}”
            </p>
          )}
          {item.kind === 'class' && (item.reasons || []).length > 0 && (
            <p className={`text-xs font-medium mt-0.5 ${item.withinLimit ? 'text-emerald-700' : 'text-red-600'}`}>{item.reasons.join(' · ')}</p>
          )}
          {item.cost && <CostBreakdown cost={item.cost} tracks={item.tracks} within={item.withinLimit} />}
          {item.detail && <p className="text-xs text-gray-400 mt-0.5">{item.detail}</p>}
          {item.at && (
            <p className="text-[11px] text-gray-400 mt-1">
              {item.ageLabel ? `${item.ageLabel} ` : ''}{ago(item.at)}
              {item.overdue && <span className="ml-2 px-1.5 py-0.5 rounded bg-red-50 text-red-600 font-medium">overdue</span>}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            {item.crmUrl && (
              <a href={item.crmUrl} target="_blank" rel="noopener noreferrer"
                className="text-xs font-medium text-indigo-600 hover:text-indigo-800">Open chat ↗</a>
            )}
            {item.link && (
              <button onClick={() => onOpenLink(item.link)}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-800">Open →</button>
            )}
            {canDismiss && (
              <button disabled={busy} onClick={() => { setDismissing(true); setNoting(false) }}
                title="Remove from this list" aria-label="Remove from this list"
                className="w-6 h-6 flex items-center justify-center rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50 text-base leading-none">
                ×
              </button>
            )}
          </div>
          {(item.actions || []).includes('mark-scheduled') && (
            <button disabled={busy} onClick={() => onAction(item, 'mark-scheduled')}
              className="text-xs font-medium px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy ? 'Saving…' : 'Mark scheduled'}
            </button>
          )}
          {(item.actions || []).includes('mark-reviewed') && !noting && (
            <button disabled={busy} onClick={() => { setNoting(true); setDismissing(false) }}
              className="text-xs font-medium px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
              Mark reviewed
            </button>
          )}
          {(item.actions || []).includes('ticket-status') && (
            <div className="flex items-center gap-1.5">
              {item.ticketStatus === 'open' && (
                <button disabled={busy} onClick={() => onAction(item, 'ticket-in-progress')}
                  className="text-xs font-medium px-2.5 py-1 rounded-lg border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 disabled:opacity-50">
                  In progress
                </button>
              )}
              <button disabled={busy} onClick={() => onAction(item, 'ticket-resolve')}
                className="text-xs font-medium px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
                {busy ? 'Saving…' : 'Resolve'}
              </button>
            </div>
          )}
          {(item.actions || []).includes('mark-followed-up') && (
            <button disabled={busy} onClick={() => onAction(item, 'mark-followed-up')}
              className="text-xs font-medium px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy ? 'Saving…' : 'Mark followed up'}
            </button>
          )}
        </div>
      </div>
      {noting && (
        <div className="mt-2.5">
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={1000} autoFocus
            placeholder="What was done? e.g. Called the student, spoke to the mentor (optional)"
            className="w-full text-sm rounded-lg border border-gray-200 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
          <div className="flex justify-end gap-2 mt-1.5">
            <button disabled={busy} onClick={() => { setNoting(false); setNote('') }}
              className="text-xs font-medium px-2.5 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50">Cancel</button>
            <button disabled={busy} onClick={() => onAction(item, 'mark-reviewed', note)}
              className="text-xs font-medium px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy ? 'Saving…' : 'Save — reviewed'}
            </button>
          </div>
        </div>
      )}
      {dismissing && canDismiss && (
        <DismissBox busy={busy} onCancel={() => setDismissing(false)}
          onSave={(dNote, days) => onDismiss(item, dNote, days)} />
      )}
    </li>
  )
}

function Drawer({ listKey, initialScenario, onClose, onChanged }) {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [scenario, setScenario] = useState(initialScenario || '')
  const [tab, setTab] = useState('open')   // 'open' | 'hidden'
  const [reloadTick, setReloadTick] = useState(0)
  // Class strength only: a From–To range ({ from, to, all }) instead of the card's 7 days.
  const [costRange, setCostRange] = useState(null)
  const [rangeLoading, setRangeLoading] = useState(false)
  const [cardMeta, setCardMeta] = useState(null)   // the card's title + hint, kept while a range is shown

  useEffect(() => {
    let alive = true
    const url = costRange
      ? `/api/admin/action-center/class-cost?${new URLSearchParams({ from: costRange.from, to: costRange.to, ...(costRange.all ? { all: '1' } : {}) })}`
      : `/api/admin/action-center/list/${listKey}`
    apiFetch(url)
      .then(d => {
        if (!alive) return
        if (!costRange) setCardMeta({ title: d.title, hint: d.hint })
        setData(d); setError('')
      })
      .catch(e => { if (alive) setError(e.message) })
      .finally(() => { if (alive) setRangeLoading(false) })
    return () => { alive = false }
  }, [listKey, reloadTick, costRange])

  const changeRange = (r) => { setRangeLoading(true); setScenario(''); setCostRange(r) }

  async function dismiss(item, note, days) {
    setBusyId(item.id)
    setError('')
    try {
      await apiFetch('/api/admin/action-center/dismiss', {
        method: 'POST', body: JSON.stringify({ listKey, itemId: item.id, note, days }),
      })
      setData(d => ({ ...d, total: d.total - 1, dismissed: (d.dismissed || 0) + 1, items: d.items.filter(i => i.id !== item.id) }))
      onChanged(false)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusyId(null)
    }
  }

  // A restored row comes back only if the problem is still there — ask the server.
  const onRestored = () => { setReloadTick(n => n + 1); onChanged(false) }

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function act(item, action, note = '') {
    setBusyId(item.id)
    setError('')
    try {
      if (action === 'mark-scheduled') {
        await apiFetch(`/api/admin/purchases/${item.id}/scheduled`, { method: 'PATCH', body: JSON.stringify({ scheduled: true }) })
      } else if (action === 'mark-reviewed') {
        await apiFetch(`/api/admin/class-feedback/${item.id}/review`, { method: 'POST', body: JSON.stringify({ done: true, note: note.trim() }) })
      } else if (action === 'mark-followed-up') {
        await apiFetch(`/api/admin/action-center/tests/${item.id}/follow-up`, { method: 'POST', body: JSON.stringify({ done: true }) })
      } else if (action === 'ticket-in-progress' || action === 'ticket-resolve') {
        // Sent to wacrm first (same as the WhatsApp Tickets page). The card is
        // read live, so no rebuild of the rest of the Action Center is needed.
        const status = action === 'ticket-resolve' ? 'resolved' : 'in_progress'
        await apiFetch(`/api/admin/whatsapp-tickets/${item.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
        if (status === 'in_progress') {
          setData(d => ({ ...d, items: d.items.map(i => (i.id === item.id ? { ...i, ticketStatus: status, tags: [status] } : i)) }))
          onChanged(false)
          return
        }
        setData(d => ({ ...d, total: d.total - 1, items: d.items.filter(i => i.id !== item.id) }))
        onChanged(false)
        return
      }
      setData(d => ({ ...d, total: d.total - 1, items: d.items.filter(i => i.id !== item.id) }))
      onChanged()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusyId(null)
    }
  }

  // Counts come from the rows in hand, so they stay right after an action removes one.
  const all = data?.items || []
  const scenarios = (data?.scenarios || []).map(sc => ({ ...sc, count: all.filter(i => (i.tags || []).includes(sc.key)).length }))
  const scenarioByKey = Object.fromEntries(scenarios.map(sc => [sc.key, sc]))
  const needle = q.trim().toLowerCase()
  const items = all
    .filter(i => !scenario || (i.tags || []).includes(scenario))
    .filter(i => !needle ||
      [i.name, i.phone, i.title, i.detail, i.comment].some(v => v && String(v).toLowerCase().includes(needle)))

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside className="relative w-full max-w-xl h-full bg-white shadow-xl flex flex-col">
        <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold text-gray-900">{data?.title || cardMeta?.title || 'Loading…'}</h3>
            {(data?.hint || cardMeta?.hint) && <p className="text-xs text-gray-400 mt-0.5">{data?.hint || cardMeta?.hint}</p>}
          </div>
          <button onClick={onClose} aria-label="Close"
            className="text-gray-400 hover:text-gray-700 text-xl leading-none px-1">×</button>
        </div>

        {data && data.canDismiss !== false && (
          <div className="px-5 pt-2 border-b border-gray-100 flex gap-4 text-sm">
            {[{ key: 'open', label: `Open · ${data.total}` }, { key: 'hidden', label: `Removed · ${data.dismissed || 0}` }].map(tb => (
              <button key={tb.key} onClick={() => setTab(tb.key)}
                className={`pb-2 -mb-px border-b-2 font-medium ${tab === tb.key
                  ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
                {tb.label}
              </button>
            ))}
          </div>
        )}

        {tab === 'hidden' && (
          <div className="flex-1 overflow-y-auto">
            <HiddenList key={reloadTick} listKey={listKey} onRestored={onRestored} />
          </div>
        )}

        {tab === 'open' && <>
        {listKey === 'classCost' && cardMeta && (
          <ClassCostFilter range={costRange} onChange={changeRange} summary={costRange ? data?.summary : null} loading={rangeLoading} />
        )}
        {data && data.total > 0 && (
          <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-3">
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, phone, class…"
              className="flex-1 text-sm rounded-lg border border-gray-200 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            <span className="text-xs text-gray-400 whitespace-nowrap">
              {items.length}{data.total > data.items.length ? ` of ${data.total}` : ''} shown
            </span>
          </div>
        )}

        {scenarios.length > 0 && (
          <div className="px-5 py-2.5 border-b border-gray-100 flex flex-wrap gap-1.5">
            {[{ key: '', label: 'All', count: all.length, tone: 'none' }, ...scenarios].map(sc => {
              const active = scenario === sc.key
              return (
                <button key={sc.key || 'all'} onClick={() => setScenario(sc.key)}
                  className={`text-xs font-medium px-2.5 py-1 rounded-full ring-1 transition-colors ${
                    active ? 'bg-indigo-600 text-white ring-indigo-600' : `${CHIP[sc.tone] || CHIP.none} hover:brightness-95`
                  }`}>
                  {sc.label} · {sc.count}
                </button>
              )
            })}
          </div>
        )}

        {error && <p className="mx-5 mt-3 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex-1 overflow-y-auto">
          {!data && !error && (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map(i => <div key={i} className="h-14 bg-gray-50 rounded-xl animate-pulse" />)}
            </div>
          )}
          {data && data.total === 0 && (
            <p className="px-5 py-12 text-center text-sm text-gray-400">Nothing here — all clear.</p>
          )}
          {data && data.total > 0 && items.length === 0 && (
            <p className="px-5 py-12 text-center text-sm text-gray-400">
              {needle ? `No match for “${q}”.` : 'Nothing left in this group.'}
            </p>
          )}
          <ul>
            {items.map(item => (
              <ItemRow key={item.id} item={item} busy={busyId === item.id} scenarioByKey={scenarioByKey}
                onAction={act} onDismiss={dismiss} onOpenLink={to => navigate(to)} canDismiss={data?.canDismiss !== false} />
            ))}
          </ul>
        </div>
        </>}
      </aside>
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function ActionCenterPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(null)   // { key, scenario } shown in the drawer
  const openList = useCallback((key, scenario = '') => setOpen({ key, scenario }), [])

  const load = useCallback((fresh = false) =>
    apiFetch(`/api/admin/action-center${fresh ? '?fresh=1' : ''}`)
      .then(d => { setData(d); setError('') })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  , [])

  const refresh = () => { setLoading(true); load(true) }

  useEffect(() => { load() }, [load])

  // An answer older than a minute came from the server's saved copy, which is
  // being rebuilt right now — ask once more shortly to show the new numbers.
  // (Same generatedAt again → this doesn't re-run, so it never loops.)
  const generatedAt = data?.generatedAt
  useEffect(() => {
    if (!generatedAt || Date.now() - new Date(generatedAt).getTime() < 60_000) return
    const timer = setTimeout(() => load(), 4000)
    return () => clearTimeout(timer)
  }, [generatedAt, load])

  // Counts go stale while the admin works; refresh them when they come back to the tab.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  const closeDrawer = useCallback(() => setOpen(null), [])
  const [showHidden, setShowHidden] = useState(false)
  const closeHidden = useCallback(() => setShowHidden(false), [])
  const t = data?.today
  const attentionTotal = (data?.queue || []).reduce((s, c) => s + c.count, 0)

  return (
    <div className="p-6 space-y-7">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Action Center</h1>
          <p className="text-gray-400 text-sm mt-0.5">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {data && <> · {attentionTotal === 0 ? 'nothing waiting on you' : `${attentionTotal} items need action`}</>}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data && <span className="text-xs text-gray-400">Updated {timeOf(data.generatedAt)}</span>}
          {data && (
            <button onClick={() => setShowHidden(true)}
              className="text-sm font-medium px-3 py-1.5 rounded-lg bg-white shadow-sm text-gray-700 hover:bg-gray-50">
              Removed items{data.dismissedTotal ? ` · ${data.dismissedTotal}` : ''}
            </button>
          )}
          <button onClick={refresh} disabled={loading}
            className="text-sm font-medium px-3 py-1.5 rounded-lg bg-white shadow-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600 bg-red-50 rounded-xl px-4 py-3">Couldn't load the Action Center: {error}</p>}

      {!data && !error && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-28 bg-white rounded-2xl shadow-sm animate-pulse" />)}
        </div>
      )}

      {data && (
        <>
          {/* 1. Today */}
          <section>
            <SectionTitle>Today</SectionTitle>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <TodayTile value={t.liveNow} label="Live sessions now" />
              <TodayTile value={t.attendanceToday.percent == null ? '—' : `${t.attendanceToday.percent}%`}
                label={t.attendanceToday.seats ? `Attendance today · ${t.attendanceToday.seats} seats` : 'Attendance today · no classes ended yet'} />
              <TodayTile value={t.tutorAlerts} label="Tutor alerts open" alert={t.tutorAlerts > 0}
                onClick={() => openList('tutorAlerts')} />
              <TodayTile value={t.sessionsOverdue} label="Sessions overdue" alert={t.sessionsOverdue > 0}
                onClick={() => openList('sessionsOverdue')} />
            </div>
          </section>

          {/* 2. Action queue */}
          <section>
            <SectionTitle className="text-red-600">🔴 Action queue — needs admin action today</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {data.queue.map(card => <QueueCard key={card.key} card={card} onOpen={openList} />)}
            </div>
          </section>

          {/* 3. Exceptions */}
          <section>
            <SectionTitle className="text-amber-600">🟡 Exceptions — trending toward a problem</SectionTitle>
            <div className="bg-white rounded-2xl shadow-sm divide-y divide-gray-100 overflow-hidden">
              {data.exceptions.map(row => (
                <div key={row.key} role="button" tabIndex={0} onClick={() => openList(row.key)} title={row.hint}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(row.key) } }}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors cursor-pointer">
                  <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${row.count ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                    <span className="text-sm text-gray-800">{row.title}</span>
                    {(row.scenarios || []).map(sc => (
                      <button key={sc.key}
                        onClick={e => { e.stopPropagation(); openList(row.key, sc.key) }}
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ring-1 hover:brightness-95 ${CHIP[sc.tone] || CHIP.none}`}>
                        {sc.label} · {sc.count}
                      </button>
                    ))}
                  </span>
                  <span className="flex items-center gap-3 flex-shrink-0">
                    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                      row.count ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-300' : 'bg-gray-50 text-gray-400'
                    }`}>{row.count}</span>
                    <span className="text-gray-300">→</span>
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Health */}
          <section>
            <SectionTitle className="text-emerald-600">🟢 Health — is the system okay overall</SectionTitle>
            <div className="bg-white rounded-2xl shadow-sm p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-5">
              {data.health.map(h => {
                const tone = TONE[h.tone] || TONE.none
                return (
                  <div key={h.key} title={h.detail}>
                    <div className="flex items-baseline justify-between mb-1.5">
                      <span className="text-xs text-gray-500">{h.label}</span>
                      <span className={`text-sm font-bold ${tone.text}`}>{h.percent == null ? '—' : `${h.percent}%`}</span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${h.percent ?? 0}%` }} />
                    </div>
                    <p className="text-[11px] text-gray-400 mt-1.5">{h.detail}</p>
                  </div>
                )
              })}
            </div>
          </section>

          {/* 5. Quick views */}
          <section>
            <SectionTitle>📊 Quick views</SectionTitle>
            <div className="flex flex-wrap gap-2">
              {QUICK_VIEWS.map(v => (
                <Link key={v.to} to={v.to}
                  className="text-xs font-medium px-3.5 py-1.5 rounded-full bg-white shadow-sm text-gray-600 hover:bg-indigo-50 hover:text-indigo-700">
                  {v.label}
                </Link>
              ))}
            </div>
          </section>
        </>
      )}

      {open && <Drawer key={`${open.key}|${open.scenario}`} listKey={open.key} initialScenario={open.scenario}
        onClose={closeDrawer} onChanged={(fresh = true) => load(fresh)} />}
      {showHidden && <HiddenDrawer onClose={closeHidden} onChanged={() => load()} />}
    </div>
  )
}
