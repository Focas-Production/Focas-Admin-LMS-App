import { useState, useEffect, useMemo } from 'react'
import { apiFetch } from '../../api'

const LEVELS = ['Foundation', 'Intermediate', 'Final']

const SECTION_TABS = [
  ['notifications', 'WhatsApp Notifications'],
  ['mentors',      'Mentor Assignments'],
  ['submissions',  'Submissions'],
  ['hidden',       'Hidden Papers'],
  ['timer',        'Test Timer'],
]

export default function TestSeriesAdminPage() {
  const [toast, setToast] = useState('')
  const [section, setSection] = useState('notifications')
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 3500) }

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto">
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-gray-900 text-white text-sm px-4 py-2.5 rounded-xl shadow-lg">{toast}</div>
      )}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Test Series</h1>
        <p className="text-gray-400 text-sm mt-1">Configure WhatsApp notifications and assign mentors to subjects.</p>
      </div>

      {/* Section tabs */}
      <div className="flex gap-2 mb-6 border-b border-gray-200">
        {SECTION_TABS.map(([v, l]) => (
          <button key={v} onClick={() => setSection(v)}
            className={`px-4 py-2.5 text-sm font-semibold -mb-px border-b-2 transition-colors ${
              section === v ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}>{l}</button>
        ))}
      </div>

      {section === 'notifications' && (
        <>
          <NotifySettings showToast={showToast} />
          <OverdueReminderSettings showToast={showToast} />
        </>
      )}
      {section === 'mentors'      && <MentorAssignments showToast={showToast} />}
      {section === 'submissions'  && <SubmissionsView showToast={showToast} onShowHidden={() => setSection('hidden')} />}
      {section === 'hidden'       && <HiddenPapersView showToast={showToast} />}
      {section === 'timer'        && <EarlySubmitSettings showToast={showToast} />}
    </div>
  )
}

// ───────────────────────── submissions (read-only + manual assign) ─────────────────────────
const STATUS_TABS = [['', 'All'], ['pending', 'Pending'], ['assigned', 'Assigned'], ['completed', 'Completed']]
const STATUS_STYLE = {
  pending:   'bg-amber-100 text-amber-700',
  assigned:  'bg-blue-100 text-blue-700',
  completed: 'bg-emerald-100 text-emerald-700',
}

// Key used for the mentor filter: '' = every mentor, 'unassigned' = the shared pool.
const mentorKey = (s) => (s.mentorId ? String(s.mentorId) : 'unassigned')

// Which date the From/To filter applies to.
//   submitted → when the student handed the paper in (workload view)
//   evaluated → when the mentor corrected it (payout view: "papers corrected this month")
const DATE_BY = [
  ['submitted', 'Submitted date'],
  ['evaluated', 'Evaluated date'],
]

// Local calendar day → YYYY-MM-DD (what <input type="date"> wants).
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
// First and last day of the month `offset` months from now (0 = this month, -1 = last month).
function monthBounds(offset) {
  const now = new Date()
  return {
    from: ymd(new Date(now.getFullYear(), now.getMonth() + offset, 1)),
    to:   ymd(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)),
  }
}
const MONTH_PRESETS = [[0, 'This month'], [-1, 'Last month']]

function SubmissionsView({ showToast, onShowHidden }) {
  const [status, setStatus] = useState('')
  const [mentorFilter, setMentorFilter] = useState('')   // '' | mentorId | 'unassigned'
  const [dateBy, setDateBy] = useState('submitted')      // 'submitted' | 'evaluated'
  const [dateFrom, setDateFrom] = useState('')           // YYYY-MM-DD
  const [dateTo, setDateTo] = useState('')               // YYYY-MM-DD
  const [rows, setRows] = useState(null)
  const [mentors, setMentors] = useState([])
  const [stats, setStats] = useState(null)               // per-mentor workload
  const [totals, setTotals] = useState(null)
  const [counts, setCounts] = useState(null)             // status totals for mentor+date filter
  const [marksBreakdown, setMarksBreakdown] = useState([]) // per-totalMarks corrected/pending
  const [overdueDays, setOverdueDays] = useState(7)      // evaluation deadline (Settings.mentorReminder)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [detailId, setDetailId] = useState(null)   // submission opened in the detail modal
  const [hideRow, setHideRow] = useState(null)     // submission in the "Hide paper" dialog
  const [hiddenCount, setHiddenCount] = useState(0) // hidden papers — excluded from everything here
  const [marksFilter, setMarksFilter] = useState(null) // null = all, else a totalMarks value (0 = no marks set)
  const [search, setSearch] = useState('')             // student name / phone, as typed
  const [query, setQuery] = useState('')               // debounced copy of search sent to the API

  const evaluatedMode = dateBy === 'evaluated'

  // Local calendar days → ISO instants, so "2 Sep" means 2 Sep in the admin's timezone.
  const applyDateParams = (params) => {
    if (dateFrom) params.set('dateFrom', new Date(`${dateFrom}T00:00:00`).toISOString())
    if (dateTo)   params.set('dateTo',   new Date(`${dateTo}T23:59:59.999`).toISOString())
    if (evaluatedMode) params.set('dateBy', 'evaluated')
  }

  const load = () => {
    setRows(null)
    const params = new URLSearchParams({ page, limit })
    if (status) params.set('status', status)
    if (mentorFilter) params.set('mentorId', mentorFilter)
    if (marksFilter !== null) params.set('totalMarks', marksFilter)
    if (query) params.set('q', query)
    applyDateParams(params)
    apiFetch(`/api/admin/test-submissions?${params.toString()}`)
      .then(d => {
        setRows(d.submissions || [])
        setTotal(d.total || 0)
        setTotalPages(d.totalPages || 1)
        setCounts(d.statusCounts || null)
        setMarksBreakdown(d.marksBreakdown || [])
        setHiddenCount(d.hiddenCount || 0)
        if (d.overdueDays) setOverdueDays(d.overdueDays)
      })
      .catch(() => { setRows([]); setTotal(0); setTotalPages(1); setCounts(null); setMarksBreakdown([]) })
  }
  const loadStats = () => {
    const params = new URLSearchParams()
    applyDateParams(params)
    const qs = params.toString()
    apiFetch(`/api/admin/test-submissions/stats${qs ? `?${qs}` : ''}`)
      .then(d => { setStats(d.stats || []); setTotals(d.totals || null) })
      .catch(() => { setStats([]); setTotals(null) })
  }
  useEffect(() => { load() }, [status, page, limit, mentorFilter, marksFilter, query, dateBy, dateFrom, dateTo])
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1) }, 350)
    return () => clearTimeout(t)
  }, [search])
  useEffect(() => { loadStats() }, [dateBy, dateFrom, dateTo])
  useEffect(() => {
    apiFetch('/api/admin/mentors').then(d => setMentors(d.mentors || [])).catch(() => {})
  }, [])

  // Reset to page 1 when a filter or the page size changes
  const onStatus   = (v) => { setStatus(v); setPage(1) }
  const onLimit    = (v) => { setLimit(v); setPage(1) }
  const onMentor   = (v) => { setMentorFilter(v); setPage(1) }
  const onMarks    = (v) => { setMarksFilter(m => (m === v ? null : v)); setPage(1) }
  const onDateFrom = (v) => { setDateFrom(v); setPage(1) }
  const onDateTo   = (v) => { setDateTo(v); setPage(1) }
  const clearDates = () => { setDateFrom(''); setDateTo(''); setPage(1) }
  const onMonth    = (offset) => { const { from, to } = monthBounds(offset); setDateFrom(from); setDateTo(to); setPage(1) }
  // Evaluated basis only ever holds completed papers, so the status tab is meaningless there.
  const onDateBy   = (v) => { setDateBy(v); setStatus(''); setPage(1) }
  const monthActive = (offset) => { const { from, to } = monthBounds(offset); return dateFrom === from && dateTo === to }

  const assign = async (id, mentorId) => {
    if (!mentorId) return
    try {
      await apiFetch(`/api/admin/test-submissions/${id}/assign`, {
        method: 'PUT', body: JSON.stringify({ mentorId }),
      })
      showToast('Assigned to mentor')
      load()
      loadStats()
    } catch (e) { showToast(e.message) }
  }

  // A hidden paper leaves this list and every count, so refresh both. If it was the
  // last row on a later page, step back a page (the effect reloads the list).
  const onHidden = () => {
    setHideRow(null)
    showToast('Paper hidden — restore it any time from Hidden Papers')
    if (rows?.length === 1 && page > 1) setPage(p => p - 1)
    else load()
    loadStats()
  }

  const selected = mentorFilter ? (stats || []).find(s => mentorKey(s) === mentorFilter) : null

  const rangeStart = total === 0 ? 0 : (page - 1) * limit + 1
  const rangeEnd   = Math.min(page * limit, total)

  return (
    <section className="bg-white rounded-2xl shadow-sm p-5">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h2 className="font-bold text-gray-900">Submissions</h2>
        {evaluatedMode ? (
          <span className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-100 text-emerald-700">
            Evaluated papers only
          </span>
        ) : (
          <div className="flex gap-1.5">
            {STATUS_TABS.map(([v, l]) => (
              <button key={v} onClick={() => onStatus(v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  status === v ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}>{l}</button>
            ))}
          </div>
        )}
      </div>
      <p className="text-xs text-gray-400 mb-4">
        {evaluatedMode
          ? 'Papers counted by the date the mentor corrected them — use this with a month range to work out each mentor’s payout.'
          : 'Assign a pending paper to a mentor manually, or let it sit in the pool for self-claim. Hide a paper that should not be evaluated (e.g. the student uploaded the wrong PDF).'}
      </p>

      {/* Date filter — by submission date (workload) or evaluation date (payout) */}
      <div className="flex flex-wrap items-end gap-2 mb-4">
        <div>
          <label className="block text-[11px] font-semibold text-gray-500 mb-1">Count by</label>
          <div className="flex rounded-lg border border-gray-200 overflow-hidden">
            {DATE_BY.map(([v, l]) => (
              <button key={v} onClick={() => onDateBy(v)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                  dateBy === v ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}>{l}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-500 mb-1">From date</label>
          <input type="date" value={dateFrom} max={dateTo || undefined} onChange={e => onDateFrom(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-500 mb-1">To date</label>
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={e => onDateTo(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
        </div>
        {MONTH_PRESETS.map(([offset, label]) => (
          <button key={label} onClick={() => onMonth(offset)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              monthActive(offset)
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                : 'border-gray-200 text-gray-600 hover:text-gray-800 hover:bg-gray-50'
            }`}>{label}</button>
        ))}
        {(dateFrom || dateTo) && (
          <button onClick={clearDates}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 text-gray-500 hover:text-gray-800 hover:bg-gray-50">
            ✕ Clear dates
          </button>
        )}
      </div>

      {/* Corrected vs pending totals — follows the mentor + date filters (not the status tab) */}
      {counts && <TotalsBar counts={counts} evaluatedOnly={evaluatedMode} />}

      {hiddenCount > 0 && (
        <p className="-mt-2 mb-4 text-xs text-gray-500">
          {hiddenCount} hidden paper{hiddenCount === 1 ? ' is' : 's are'} not counted anywhere on this page.{' '}
          <button onClick={onShowHidden} className="font-semibold text-indigo-600 hover:text-indigo-700">View hidden papers →</button>
        </p>
      )}

      {/* Per-paper-marks breakdown (25 / 50 / 100 mark papers) */}
      {marksBreakdown.length > 0 && (
        <MarksBreakdown items={marksBreakdown} evaluatedOnly={evaluatedMode} value={marksFilter} onChange={onMarks} />
      )}

      {stats !== null && stats.length > 0 && (
        <MentorFilter stats={stats} totals={totals} value={mentorFilter} onChange={onMentor}
          status={status} onStatus={onStatus} evaluatedOnly={evaluatedMode} />
      )}

      {/* Student search (name or phone) */}
      <div className="flex items-center gap-2 mb-3">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search student name or phone…"
          className="w-full sm:w-72 px-3 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
        {search && (
          <button onClick={() => setSearch('')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 text-gray-500 hover:text-gray-800 hover:bg-gray-50">
            ✕ Clear
          </button>
        )}
      </div>

      {rows === null ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : !rows.length ? (
        <p className="text-sm text-gray-500">
          No {evaluatedMode ? 'evaluated papers' : 'submissions'}{status ? ` with status "${status}"` : ''}
          {selected ? ` for ${mentorLabel(selected)}` : ''}
          {marksFilter !== null ? ` for ${marksFilter ? `${marksFilter}-mark` : 'no-marks'} papers` : ''}
          {query ? ` matching "${query}"` : ''}
          {dateFrom || dateTo ? ' in the selected date range' : ''} yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs">
              <tr>
                <th className="text-left font-semibold px-3 py-2.5">Student</th>
                <th className="text-left font-semibold px-3 py-2.5">Level</th>
                <th className="text-left font-semibold px-3 py-2.5">Subject</th>
                <th className="text-left font-semibold px-3 py-2.5">Chapter</th>
                <th className="text-left font-semibold px-3 py-2.5">Paper</th>
                <th className="text-center font-semibold px-3 py-2.5">Marks</th>
                <th className="text-left font-semibold px-3 py-2.5">Mentor</th>
                <th className="text-left font-semibold px-3 py-2.5">{evaluatedMode ? 'Evaluated on' : 'Submitted on'}</th>
                {!evaluatedMode && <th className="text-center font-semibold px-3 py-2.5">Waiting</th>}
                <th className="text-center font-semibold px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r._id} onClick={() => setDetailId(r._id)}
                  className="border-t border-gray-50 cursor-pointer hover:bg-gray-50">
                  <td className="px-3 py-2.5">
                    <p className="text-gray-800 font-medium">{r.studentName || '—'}</p>
                    <p className="text-xs text-gray-400">{r.studentPhone}</p>
                  </td>
                  <td className="px-3 py-2.5 text-gray-600">{r.level || '—'}</td>
                  <td className="px-3 py-2.5 text-gray-600">{r.subject}</td>
                  <td className="px-3 py-2.5 text-gray-600">
                    {r.chapter || '—'}
                    {r.unit && <span className="block text-[11px] text-indigo-500">{r.unit}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-gray-600">{r.fileName}</td>
                  <td className="px-3 py-2.5 text-center text-gray-600">
                    {r.status === 'completed' && r.awardedMarks != null
                      ? <span className="font-semibold text-emerald-700">{r.awardedMarks}/{r.totalMarks}</span>
                      : r.totalMarks}
                  </td>
                  <td className="px-3 py-2.5" onClick={e => e.stopPropagation()}>
                    {r.status === 'completed' ? (
                      <span className="text-gray-600">
                        {r.mentor?.name || '—'}
                        {r.reviewEditedAt && (
                          <span title={`Mentor changed the video / corrected sheet on ${fmtDate(r.reviewEditedAt)}`}
                            className="ml-1.5 text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full font-semibold">updated</span>
                        )}
                      </span>
                    ) : (
                      <select defaultValue={r.mentor?._id || ''} onChange={e => assign(r._id, e.target.value)}
                        className="px-2 py-1 text-xs border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400">
                        <option value="">{r.mentor ? r.mentor.name : 'Pool — assign…'}</option>
                        {mentors.map(m => <option key={m._id} value={m._id}>{m.name || m.phoneNumber}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap text-xs">
                    {fmtDay(evaluatedMode ? r.evaluatedAt : r.createdAt)}
                    {r.earlySubmit && (
                      <span title="Submitted before the timer ended — the admin exception was on"
                        className="ml-1.5 text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full font-semibold">early</span>
                    )}
                  </td>
                  {!evaluatedMode && (
                    <td className="px-3 py-2.5 text-center whitespace-nowrap text-xs">
                      <WaitingCell row={r} overdueDays={overdueDays} />
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[r.status] || ''}`}>
                      {r.status}{r.assignedVia ? ` · ${r.assignedVia}` : ''}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right" onClick={e => e.stopPropagation()}>
                    <HideButton onClick={() => setHideRow(r)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination footer */}
      {rows !== null && total > 0 && (
        <div className="flex items-center justify-between flex-wrap gap-3 mt-4 pt-4 border-t border-gray-100">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span>Rows per page:</span>
            <select value={limit} onChange={e => onLimit(Number(e.target.value))}
              className="px-2 py-1 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400">
              {[10, 20, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span className="ml-1">{rangeStart}–{rangeEnd} of {total}</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
              ← Previous
            </button>
            <span className="text-xs text-gray-500">Page {page} of {totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
              Next →
            </button>
          </div>
        </div>
      )}

      {detailId && (
        <SubmissionDetailModal id={detailId} onClose={() => setDetailId(null)}
          onHide={(sub) => { setDetailId(null); setHideRow(sub) }} />
      )}
      {hideRow && <HideDialog row={hideRow} onClose={() => setHideRow(null)} onHidden={onHidden} />}
    </section>
  )
}

// ───────────────────────── hide / restore ─────────────────────────
// "Hide" is this page's delete: the paper and its files are kept, but it drops out of
// every list and count (mentor queue, workload, payout, reminders, the student's
// table/report and attempt count). Restorable from the Hidden Papers section.
const HIDE_REASONS = ['Wrong PDF uploaded', 'Duplicate submission', 'Blank or unreadable answer sheet']
const HIDE_REASON_MAX = 200

function EyeOffIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  )
}

function HideButton({ onClick }) {
  return (
    <button onClick={onClick} title="Hide this paper — it is kept and can be restored from Hidden Papers"
      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-gray-500 hover:text-rose-700 hover:bg-rose-50">
      <EyeOffIcon /> Hide
    </button>
  )
}

// Confirm + reason for hiding one paper. `row` is a list row or the full detail —
// both carry the snapshot fields and a populated mentor.
function HideDialog({ row, onClose, onHidden }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valid = reason.trim().length >= 3

  const submit = async () => {
    if (!valid || busy) return
    setBusy(true); setError('')
    try {
      await apiFetch(`/api/admin/test-submissions/${row._id}/hide`, {
        method: 'POST', body: JSON.stringify({ reason: reason.trim() }),
      })
      onHidden()
    } catch (e) {
      setError(e.message || 'Could not hide this paper')
      setBusy(false)
    }
  }

  const mentorName = row.mentor?.name || row.mentor?.phoneNumber || 'the mentor'

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40" onClick={busy ? undefined : onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="hide-paper-title"
        className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-4">
          <h2 id="hide-paper-title" className="font-bold text-gray-900">Hide this paper?</h2>

          <div className="mt-3 bg-gray-50 rounded-xl px-4 py-3 text-sm">
            <p className="font-semibold text-gray-900">{row.studentName || 'Student'}{row.studentPhone ? <span className="font-normal text-gray-500"> · {row.studentPhone}</span> : null}</p>
            <p className="text-xs text-gray-600 mt-0.5">{[row.subject, row.chapter, row.fileName].filter(Boolean).join(' · ')}</p>
            <span className={`inline-block mt-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLE[row.status] || ''}`}>
              {row.status}{row.status !== 'pending' && row.mentor ? ` · ${mentorName}` : ''}
            </span>
          </div>

          {row.status === 'completed' && (
            <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Already evaluated by {mentorName}{row.awardedMarks != null ? ` (${row.awardedMarks}/${row.totalMarks})` : ''}.
              Hiding it also takes it out of their evaluated count (payout) and out of the student’s marks.
            </p>
          )}

          <ul className="mt-3 space-y-1 text-xs text-gray-600 list-disc pl-4">
            <li>{row.status === 'assigned' ? `It leaves ${mentorName}’s queue and` : 'It leaves'} every count — pending, mentor workload, payout and reminders.</li>
            <li>The student gets this attempt back and can submit this test again.</li>
            <li>Nothing is deleted. You can restore it any time from <strong>Hidden Papers</strong>.</li>
          </ul>

          <label htmlFor="hide-reason" className="block text-xs font-semibold text-gray-600 mt-4 mb-1.5">Reason</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {HIDE_REASONS.map(r => (
              <button key={r} type="button" onClick={() => setReason(r)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  reason === r ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}>{r}</button>
            ))}
          </div>
          <textarea id="hide-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={HIDE_REASON_MAX} rows={2}
            placeholder="Why is this paper being hidden?"
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400 resize-none" />
          <p className="text-[10px] text-gray-400 text-right">{reason.length}/{HIDE_REASON_MAX}</p>

          {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-gray-100 bg-gray-50/60">
          <button onClick={onClose} disabled={busy}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-50">Cancel</button>
          <button onClick={submit} disabled={!valid || busy}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:bg-gray-300">
            {busy ? 'Hiding…' : 'Hide paper'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Hidden Papers section — everything an admin hid, newest first, with Restore.
function HiddenPapersView({ showToast }) {
  const [rows, setRows] = useState(null)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [detailId, setDetailId] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const load = () => {
    setRows(null)
    apiFetch(`/api/admin/test-submissions/hidden?page=${page}&limit=${limit}`)
      .then(d => { setRows(d.submissions || []); setTotal(d.total || 0); setTotalPages(d.totalPages || 1) })
      .catch(() => { setRows([]); setTotal(0); setTotalPages(1) })
  }
  useEffect(() => { load() }, [page, limit])

  const onLimit = (v) => { setLimit(v); setPage(1) }

  // `row` is a list row or the detail modal's submission (the modal has no otherAttempts).
  const restore = async (row) => {
    if (busyId) return
    const where = row.status === 'completed'
      ? 'the completed papers, with its marks'
      : row.status === 'assigned' && row.mentor
        ? `${row.mentor.name || row.mentor.phoneNumber || 'the mentor'}’s queue`
        : 'the mentor pool'
    const others = row.otherAttempts ?? 0
    const note = others > 0
      ? `\n\nThe student has ${others} other submission${others === 1 ? '' : 's'} of this paper that still count — after restoring, this one counts as well.`
      : ''
    if (!window.confirm(`Restore this paper?\n\nIt goes back to ${where} and counts again everywhere.${note}`)) return
    setBusyId(row._id)
    try {
      await apiFetch(`/api/admin/test-submissions/${row._id}/restore`, { method: 'POST' })
      showToast('Paper restored')
      setDetailId(null)
      if (rows?.length === 1 && page > 1) setPage(p => p - 1)
      else load()
    } catch (e) { showToast(e.message) } finally { setBusyId(null) }
  }

  const rangeStart = total === 0 ? 0 : (page - 1) * limit + 1
  const rangeEnd   = Math.min(page * limit, total)

  return (
    <section className="bg-white rounded-2xl shadow-sm p-5">
      <h2 className="font-bold text-gray-900 mb-1">Hidden Papers</h2>
      <p className="text-xs text-gray-400 mb-4">
        Papers hidden from mentors and from every count — for example when a student uploaded the wrong PDF.
        Nothing here is deleted; restore a paper to put it back where it was.
      </p>

      {rows === null ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : !rows.length ? (
        <p className="text-sm text-gray-500">No hidden papers.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs">
              <tr>
                <th className="text-left font-semibold px-3 py-2.5">Student</th>
                <th className="text-left font-semibold px-3 py-2.5">Paper</th>
                <th className="text-left font-semibold px-3 py-2.5">When hidden, it was</th>
                <th className="text-left font-semibold px-3 py-2.5">Submitted on</th>
                <th className="text-left font-semibold px-3 py-2.5">Hidden</th>
                <th className="text-left font-semibold px-3 py-2.5">Reason</th>
                <th className="px-3 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r._id} onClick={() => setDetailId(r._id)}
                  className="border-t border-gray-50 cursor-pointer hover:bg-gray-50 align-top">
                  <td className="px-3 py-2.5">
                    <p className="text-gray-800 font-medium">{r.studentName || '—'}</p>
                    <p className="text-xs text-gray-400">{r.studentPhone}</p>
                  </td>
                  <td className="px-3 py-2.5 text-gray-600">
                    <p>{r.fileName || '—'}</p>
                    <p className="text-xs text-gray-400">{[r.level, r.subject, r.chapter].filter(Boolean).join(' · ')}</p>
                    {r.otherAttempts > 0 && (
                      <span className="mt-1 inline-block px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-semibold"
                        title="Other submissions of this paper by the same student that are still counted">
                        {r.otherAttempts} other attempt{r.otherAttempts === 1 ? '' : 's'} on record
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[r.status] || ''}`}>
                      {r.status}{r.status === 'completed' && r.awardedMarks != null ? ` · ${r.awardedMarks}/${r.totalMarks}` : ''}
                    </span>
                    {r.mentor && <p className="text-xs text-gray-500 mt-1">{r.mentor.name || r.mentor.phoneNumber}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap text-xs">{fmtDay(r.createdAt)}</td>
                  <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                    <p className="text-gray-600">{fmtDay(r.hiddenAt)}</p>
                    <p className="text-gray-400">{r.hiddenBy?.name || r.hiddenBy?.phoneNumber || '—'}</p>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-gray-600 max-w-[220px] break-words">{r.hiddenReason || '—'}</td>
                  <td className="px-3 py-2.5 text-right" onClick={e => e.stopPropagation()}>
                    <button onClick={() => restore(r)} disabled={!!busyId}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50">
                      {busyId === r._id ? 'Restoring…' : 'Restore'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows !== null && total > 0 && (
        <div className="flex items-center justify-between flex-wrap gap-3 mt-4 pt-4 border-t border-gray-100">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span>Rows per page:</span>
            <select value={limit} onChange={e => onLimit(Number(e.target.value))}
              className="px-2 py-1 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400">
              {[10, 20, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span className="ml-1">{rangeStart}–{rangeEnd} of {total}</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
              ← Previous
            </button>
            <span className="text-xs text-gray-500">Page {page} of {totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
              Next →
            </button>
          </div>
        </div>
      )}

      {detailId && (
        <SubmissionDetailModal id={detailId} onClose={() => setDetailId(null)}
          onRestore={(sub) => restore({ ...sub, otherAttempts: rows?.find(r => r._id === sub._id)?.otherAttempts })}
          restoring={busyId === detailId} />
      )}
    </section>
  )
}

// How long a paper has been waiting. Assigned papers count from the moment the mentor
// got them (assignedAt); pool papers from submission. Red once past the deadline.
function WaitingCell({ row, overdueDays }) {
  if (row.status === 'completed') return <span className="text-gray-300">—</span>
  const since = row.status === 'assigned' ? (row.assignedAt || row.createdAt) : row.createdAt
  const d = daysSince(since)
  if (d == null) return <span className="text-gray-300">—</span>
  const overdue = row.status === 'assigned' && d >= overdueDays
  return (
    <span className={`font-semibold ${overdue ? 'text-red-600' : 'text-gray-500'}`}
      title={row.status === 'assigned' ? `With mentor for ${d} day(s)` : `In pool for ${d} day(s)`}>
      {d}d{overdue ? ' · overdue' : ''}
    </span>
  )
}

// ───────────────────────── totals bar (corrected vs pending) ─────────────────────────
// evaluatedOnly: the evaluated-date basis only ever holds corrected papers, so the
// pending tiles would always read 0 — show a single "papers evaluated" tile instead.
function TotalsBar({ counts, evaluatedOnly }) {
  const incomplete = (counts.pending || 0) + (counts.assigned || 0)
  const tiles = evaluatedOnly
    ? [['Papers evaluated', counts.completed || 0, 'text-emerald-600', 'in the selected range · basis for mentor payout']]
    : [
      ['Total papers', counts.total || 0,     'text-gray-900',    null],
      ['Corrected',    counts.completed || 0, 'text-emerald-600', null],
      ['Pending',      incomplete,            'text-amber-600',
        `${counts.pending || 0} in pool · ${counts.assigned || 0} in progress`],
    ]
  return (
    <div className={`grid gap-2 mb-4 ${evaluatedOnly ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-3'}`}>
      {tiles.map(([label, n, color, sub]) => (
        <div key={label} className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70">
          <span className={`block text-xl font-bold leading-none ${color}`}>{n}</span>
          <span className="block text-[11px] text-gray-500 mt-1">{label}</span>
          {sub && <span className="block text-[10px] text-gray-400 mt-0.5">{sub}</span>}
        </div>
      ))}
    </div>
  )
}

// Per-paper-marks breakdown: for each distinct totalMarks (25/50/100…), how many
// papers are corrected vs still pending (pool + in progress) under the current filters.
// On the evaluated basis every paper is corrected, so only the evaluated count is shown —
// handy when the mentor rate differs per paper size.
// Clicking a tile filters the list to that paper size; clicking it again clears the filter.
function MarksBreakdown({ items, evaluatedOnly, value, onChange }) {
  return (
    <div className="mb-4">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
        By paper marks <span className="normal-case font-normal text-gray-400">— click to filter</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {items.map(m => {
          const incomplete = (m.pending || 0) + (m.assigned || 0)
          const active = value === m.totalMarks
          return (
            <button type="button" key={m.totalMarks} onClick={() => onChange(m.totalMarks)} aria-pressed={active}
              className={`text-left px-3.5 py-2.5 rounded-xl border min-w-[150px] transition-colors ${
                active ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500' : 'border-gray-200 bg-white hover:bg-gray-50'
              }`}>
              <p className="text-sm font-bold text-gray-900 leading-none">
                {m.totalMarks ? `${m.totalMarks} marks` : 'No marks set'}
                <span className="ml-1.5 text-[11px] font-medium text-gray-400">{m.total} papers</span>
              </p>
              <div className="flex items-center gap-3 mt-1.5 text-xs">
                <span className="font-semibold text-emerald-700">{m.completed || 0} {evaluatedOnly ? 'evaluated' : 'corrected'}</span>
                {!evaluatedOnly && (
                  <span className={`font-semibold ${incomplete ? 'text-amber-600' : 'text-gray-300'}`}>{incomplete} pending</span>
                )}
              </div>
            </button>
          )
        })}
        {value !== null && (
          <button type="button" onClick={() => onChange(value)}
            className="self-center px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 text-gray-500 hover:text-gray-800 hover:bg-gray-50">
            ✕ All marks
          </button>
        )}
      </div>
    </div>
  )
}

// ───────────────────────── mentor filter ─────────────────────────
// A mentor row can be a real mentor, or the shared pool (mentorId === null).
const isPool       = (s) => !s.mentorId
const mentorLabel  = (s) => (isPool(s) ? 'Unassigned' : (s.name || s.phoneNumber || 'Mentor'))
const mentorSub    = (s) => (isPool(s) ? 'Shared pool' : (s.name ? s.phoneNumber : ''))
const incompleteOf = (s) => s.pending + s.assigned

// Two-letter avatar: initials when the mentor has a name, else the phone's last two digits.
function initials(s) {
  if (isPool(s)) return '—'
  const words = (s.name || '').trim().split(/\s+/).filter(Boolean)
  if (words.length) return words.slice(0, 2).map(w => w[0]).join('').toUpperCase()
  return (s.phoneNumber || '').slice(-2) || '?'
}

// evaluatedOnly: the evaluated-date basis — every paper here is corrected, so the chips
// show a plain "N evaluated" count (the payout figure) instead of done-vs-pending.
function MentorFilter({ stats, totals, value, onChange, status, onStatus, evaluatedOnly }) {
  const [query, setQuery] = useState('')
  const searchable = stats.length > 6

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    // The shared pool has no mentor to pay, and can't hold evaluated papers anyway.
    const base = evaluatedOnly ? stats.filter(s => !isPool(s)) : stats
    if (!q) return base
    return base.filter(s => `${mentorLabel(s)} ${s.phoneNumber || ''}`.toLowerCase().includes(q))
  }, [stats, query, evaluatedOnly])

  const selected = value ? stats.find(s => mentorKey(s) === value) : null

  return (
    <div className="mb-5">
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
          {evaluatedOnly ? 'Papers evaluated per mentor' : 'Mentor workload'}
        </p>
        {searchable && (
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search mentor…"
            className="w-44 px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
        )}
      </div>

      {/* Horizontal strip — stays one row and scrolls however many mentors there are */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        <MentorChip active={value === ''} onClick={() => onChange('')} evaluatedOnly={evaluatedOnly}
          avatar="ALL" label="All mentors" sub={`${stats.filter(s => !isPool(s)).length} mentors`}
          done={totals?.completed || 0} incomplete={(totals?.pending || 0) + (totals?.assigned || 0)}
          overdue={totals?.overdue || 0} />
        {visible.map(s => (
          <MentorChip key={mentorKey(s)} active={value === mentorKey(s)} onClick={() => onChange(mentorKey(s))}
            avatar={initials(s)} label={mentorLabel(s)} sub={mentorSub(s)} pool={isPool(s)} evaluatedOnly={evaluatedOnly}
            done={s.completed} incomplete={incompleteOf(s)} overdue={s.overdue || 0} />
        ))}
        {!visible.length && <p className="text-xs text-gray-400 py-3">No mentor matches “{query}”.</p>}
      </div>

      {selected && (
        <MentorSummary stat={selected} status={status} onStatus={onStatus} onClear={() => onChange('')}
          evaluatedOnly={evaluatedOnly} />
      )}
    </div>
  )
}

function MentorChip({ avatar, label, sub, done, incomplete, overdue = 0, active, pool, evaluatedOnly, onClick }) {
  const total = done + incomplete
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <button onClick={onClick} title={evaluatedOnly ? `${label}: ${done} evaluated` : `${label}: ${done} of ${total} evaluated`}
      className={`shrink-0 w-[190px] text-left p-2.5 rounded-xl border transition-all ${
        active
          ? 'border-indigo-500 bg-indigo-50/60 shadow-sm ring-1 ring-indigo-500/20'
          : `bg-white hover:border-gray-300 hover:shadow-sm ${pool ? 'border-dashed border-gray-300' : 'border-gray-200'}`
      }`}>
      <div className="flex items-center gap-2.5">
        <span className={`w-8 h-8 shrink-0 rounded-lg grid place-items-center text-[11px] font-bold tracking-tight ${
          active ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-500'
        }`}>{avatar}</span>
        <span className="min-w-0">
          <span className={`block text-[13px] font-semibold truncate ${active ? 'text-indigo-900' : 'text-gray-800'}`}>{label}</span>
          <span className="block text-[11px] text-gray-400 truncate">{sub || ' '}</span>
        </span>
      </div>

      {evaluatedOnly ? (
        <div className="mt-2.5 flex items-baseline gap-1.5">
          <span className={`text-xl font-bold leading-none ${done ? 'text-emerald-700' : 'text-gray-300'}`}>{done}</span>
          <span className="text-[11px] font-semibold text-gray-500">evaluated</span>
        </div>
      ) : (
        <>
          {/* completion bar */}
          <div className="mt-2.5 h-1.5 rounded-full bg-gray-100 overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-center justify-between mt-1.5 text-[11px]">
            <span className="font-semibold text-emerald-700">{done} done</span>
            <span className={`font-semibold ${incomplete ? 'text-amber-600' : 'text-gray-300'}`}>{incomplete} pending</span>
          </div>
          {overdue > 0 && (
            <span className="mt-1.5 inline-block px-1.5 py-0.5 rounded-md bg-red-100 text-red-700 text-[10px] font-bold">
              ⚠ {overdue} overdue
            </span>
          )}
        </>
      )}
    </button>
  )
}

// Detail strip for the selected mentor — the stat tiles double as status filters.
// On the evaluated basis there is nothing to filter by status, so only the count shows.
function MentorSummary({ stat, status, onStatus, onClear, evaluatedOnly }) {
  const total = stat.total
  const pct = total ? Math.round((stat.completed / total) * 100) : 0
  const tiles = evaluatedOnly
    ? [['', 'Papers evaluated', stat.completed, 'text-emerald-600']]
    : [
      ['',          'Total',       total,         'text-gray-900'],
      ['pending',   'In pool',     stat.pending,  'text-amber-600'],
      ['assigned',  'In progress', stat.assigned, 'text-blue-600'],
      ['completed', 'Completed',   stat.completed,'text-emerald-600'],
    ]
  return (
    <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-bold text-gray-900">{mentorLabel(stat)}</p>
          <p className="text-xs text-gray-500">
            {isPool(stat)
              ? 'Papers waiting for a mentor to claim or be assigned.'
              : evaluatedOnly
                ? `${stat.completed} paper${stat.completed === 1 ? '' : 's'} corrected in the selected range${stat.phoneNumber ? ` · ${stat.phoneNumber}` : ''}`
                : `${pct}% evaluated · ${incompleteOf(stat)} still pending${stat.phoneNumber ? ` · ${stat.phoneNumber}` : ''}`}
          </p>
          {!evaluatedOnly && stat.overdue > 0 && (
            <span className="mt-1 inline-block px-2 py-0.5 rounded-md bg-red-100 text-red-700 text-[11px] font-bold">
              ⚠ {stat.overdue} paper{stat.overdue === 1 ? '' : 's'} past the evaluation deadline
            </span>
          )}
        </div>
        <button onClick={onClear} className="text-xs font-semibold text-gray-500 hover:text-gray-800">✕ Clear</button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
        {tiles.map(([val, label, n, color]) => (
          <button key={label} onClick={() => onStatus(val)} disabled={evaluatedOnly}
            className={`px-3 py-2 rounded-lg border text-left transition-colors disabled:cursor-default ${
              status === val ? 'border-indigo-400 bg-white ring-1 ring-indigo-400/30' : 'border-gray-200 bg-white hover:border-gray-300'
            }`}>
            <span className={`block text-lg font-bold leading-none ${color}`}>{n}</span>
            <span className="block text-[11px] text-gray-500 mt-1">{label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ───────────────────────── submission detail (full drill-down) ─────────────────────────
function fmtDate(d) {
  if (!d) return '—'
  const dt = new Date(d)
  return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleString()
}
// Date only (e.g. "6 Sep 2026") — for the table's Submitted/Evaluated column.
function fmtDay(d) {
  if (!d) return '—'
  const dt = new Date(d)
  return Number.isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
// Whole days elapsed since `d` (null when missing/invalid).
function daysSince(d) {
  if (!d) return null
  const t = new Date(d).getTime()
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86400000))
}

// Open a file/document in a new tab. The blank window is opened synchronously (before
// the await) so browsers don't treat it as a popup and block it.
async function openInTab(path, onError) {
  const win = window.open('', '_blank')
  try {
    const { url } = await apiFetch(path)
    if (win) win.location = url
    else window.location.href = url
  } catch (e) {
    if (win) win.close()
    onError?.(e.message || 'Unable to open document')
  }
}

function InfoRow({ label, children }) {
  return (
    <div className="flex gap-2 text-sm py-1">
      <span className="w-32 flex-shrink-0 text-gray-400">{label}</span>
      <span className="text-gray-800 font-medium break-words">{children}</span>
    </div>
  )
}

function DocBtn({ children, onClick, disabled, color = 'indigo' }) {
  const styles = {
    indigo:  'bg-indigo-50 text-indigo-700 hover:bg-indigo-100',
    emerald: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
    amber:   'bg-amber-50 text-amber-700 hover:bg-amber-100',
    rose:    'bg-rose-50 text-rose-700 hover:bg-rose-100',
  }
  return (
    <button onClick={onClick} disabled={disabled}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 ${styles[color]}`}>
      {children}
    </button>
  )
}

// onHide(sub): offered for a visible paper. onRestore(sub): offered for a hidden one.
function SubmissionDetailModal({ id, onClose, onHide, onRestore, restoring = false }) {
  const [sub, setSub] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setSub(null); setError('')
    apiFetch(`/api/admin/test-submissions/${id}`)
      .then(d => setSub(d.submission))
      .catch(e => setError(e.message || 'Failed to load submission'))
  }, [id])

  const base = `/api/admin/test-submissions/${id}`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 sticky top-0 bg-white">
          <h2 className="font-bold text-gray-900">Test Submission Details</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-lg leading-none">✕</button>
        </div>

        {error ? (
          <div className="p-6 text-sm text-red-600">{error}</div>
        ) : !sub ? (
          <div className="p-6 text-sm text-gray-400">Loading…</div>
        ) : (
          <div className="p-5 space-y-5">
            {sub.hidden && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
                <p className="text-sm font-semibold text-rose-800">Hidden — not evaluated or counted anywhere</p>
                <p className="text-xs text-rose-700 mt-0.5">
                  {fmtDate(sub.hiddenAt)}{sub.hiddenBy ? ` · by ${sub.hiddenBy.name || sub.hiddenBy.phoneNumber}` : ''}
                </p>
                {sub.hiddenReason && <p className="text-sm text-rose-900 mt-1.5">{sub.hiddenReason}</p>}
                {onRestore && (
                  <button onClick={() => onRestore(sub)} disabled={restoring}
                    className="mt-2.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-50 disabled:opacity-50">
                    {restoring ? 'Restoring…' : 'Restore paper'}
                  </button>
                )}
              </div>
            )}

            {/* Student */}
            <div className="bg-gray-50 rounded-xl px-4 py-3">
              <p className="text-xs text-gray-400 mb-1">Student</p>
              <p className="text-gray-900 font-semibold">{sub.studentName || '—'}</p>
              <p className="text-sm text-gray-500">{sub.studentPhone || '—'}</p>
            </div>

            {/* Test info */}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Test</p>
              <InfoRow label="Test type">{sub.testSeriesType || '—'}</InfoRow>
              <InfoRow label="Level">{sub.level || '—'}</InfoRow>
              <InfoRow label="Subject">{sub.subject || '—'}</InfoRow>
              <InfoRow label="Chapter">{sub.chapter || '—'}</InfoRow>
              {sub.unit && <InfoRow label="Unit / Part">{sub.unit}</InfoRow>}
              <InfoRow label="Paper">{sub.fileName || '—'}</InfoRow>
              <InfoRow label="Duration">{sub.testDuration ? `${sub.testDuration} min` : '—'}</InfoRow>
              <InfoRow label="Total marks">{sub.totalMarks ?? '—'}</InfoRow>
              <InfoRow label="Status">
                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[sub.status] || ''}`}>
                  {sub.status}{sub.assignedVia ? ` · ${sub.assignedVia}` : ''}
                </span>
              </InfoRow>
              <InfoRow label="Started at">{fmtDate(sub.startedAt)}</InfoRow>
              <InfoRow label="Submitted at">
                {fmtDate(sub.submittedAt || sub.createdAt)}
                {sub.earlySubmit && <span className="ml-2 text-xs text-amber-700">(before the timer ended)</span>}
              </InfoRow>
              {sub.assignedAt && (
                <InfoRow label="Assigned at">
                  {fmtDate(sub.assignedAt)}
                  {sub.status === 'assigned' && <span className="ml-2 text-xs text-gray-400">({daysSince(sub.assignedAt)} days with mentor)</span>}
                </InfoRow>
              )}
            </div>

            {/* Documents */}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Documents</p>
              <div className="flex flex-wrap gap-2">
                <DocBtn disabled={!sub.hasQuestionPaper} onClick={() => openInTab(`${base}/question-paper`, setError)}>
                  📄 Question Paper
                </DocBtn>
                <DocBtn color="emerald" disabled={!sub.hasAnswerKey} onClick={() => openInTab(`${base}/answer-key`, setError)}>
                  ✅ Answer Key
                </DocBtn>
              </div>
              {!sub.hasQuestionPaper && !sub.hasAnswerKey && (
                <p className="text-xs text-gray-400 mt-2">No question paper / answer key attached to this test.</p>
              )}
            </div>

            {/* Student's uploaded answer sheet(s) */}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Student's Answer Sheet</p>
              {(sub.answerFiles || []).length === 0 ? (
                <p className="text-xs text-gray-400">No files uploaded.</p>
              ) : (
                <div className="space-y-2">
                  {sub.answerFiles.map(f => (
                    <div key={f.key} className="flex items-center justify-between gap-2 bg-gray-50 rounded-lg px-3 py-2">
                      <span className="text-sm text-gray-700 truncate" title={f.name}>{f.name}</span>
                      <div className="flex gap-2 flex-shrink-0">
                        <DocBtn onClick={() => openInTab(`${base}/file?key=${encodeURIComponent(f.key)}&inline=1`, setError)}>View</DocBtn>
                        <DocBtn color="amber" onClick={() => openInTab(`${base}/file?key=${encodeURIComponent(f.key)}`, setError)}>Download</DocBtn>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Evaluation */}
            {sub.status === 'completed' ? (
              <div className="border-t border-gray-100 pt-4">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Evaluation</p>
                <InfoRow label="Mentor">{sub.mentor?.name || '—'}{sub.mentor?.phoneNumber ? ` · ${sub.mentor.phoneNumber}` : ''}</InfoRow>
                <InfoRow label="Marks awarded">
                  <span className="font-semibold text-emerald-700">{sub.awardedMarks ?? '—'}/{sub.totalMarks}</span>
                </InfoRow>
                <InfoRow label="Evaluated at">{fmtDate(sub.evaluatedAt)}</InfoRow>
                {sub.mentorNotes && (
                  <div className="mt-2">
                    <p className="text-xs text-gray-400 mb-1">Mentor notes</p>
                    <p className="text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 whitespace-pre-wrap">{sub.mentorNotes}</p>
                  </div>
                )}

                {/* Corrected / evaluated sheet(s) */}
                <div className="mt-3">
                  <p className="text-xs text-gray-400 mb-1.5">Evaluated Sheet</p>
                  {(sub.evaluatedFiles || []).length === 0 ? (
                    <p className="text-xs text-gray-400">No corrected sheet uploaded.</p>
                  ) : (
                    <div className="space-y-2">
                      {sub.evaluatedFiles.map(f => (
                        <div key={f.key} className="flex items-center justify-between gap-2 bg-gray-50 rounded-lg px-3 py-2">
                          <span className="text-sm text-gray-700 truncate" title={f.name}>{f.name}</span>
                          <div className="flex gap-2 flex-shrink-0">
                            <DocBtn color="emerald" onClick={() => openInTab(`${base}/file?key=${encodeURIComponent(f.key)}&inline=1`, setError)}>View</DocBtn>
                            <DocBtn color="amber" onClick={() => openInTab(`${base}/file?key=${encodeURIComponent(f.key)}`, setError)}>Download</DocBtn>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Drive / review link */}
                {sub.reviewVideoUrl && (
                  <div className="mt-3">
                    <p className="text-xs text-gray-400 mb-1.5">Drive Link / Review Video</p>
                    <a href={sub.reviewVideoUrl} target="_blank" rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100">
                      🔗 Open Link ↗
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="border-t border-gray-100 pt-4">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Evaluation</p>
                <p className="text-sm text-gray-500">
                  Not evaluated yet{sub.mentor?.name ? ` — assigned to ${sub.mentor.name}` : ' — sitting in the mentor pool'}.
                </p>
              </div>
            )}

            {/* Mentor fixes after evaluating: who changed the video / sheets, with the old ones still openable */}
            {(sub.reviewEdits || []).length > 0 && (
              <div className="border-t border-gray-100 pt-4">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                  Changes by mentor <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 normal-case tracking-normal">{sub.reviewEdits.length}</span>
                </p>
                <ul className="space-y-3">
                  {[...sub.reviewEdits].reverse().map((e, i) => (
                    <li key={i} className="bg-amber-50/60 rounded-lg px-3 py-2.5 text-xs text-gray-700 space-y-1.5">
                      <p className="text-gray-500">
                        <span className="font-semibold text-gray-700">{fmtDate(e.at)}</span>
                        {e.by ? ` · ${e.by.name || e.by.phoneNumber}` : ''}
                      </p>
                      {e.oldVideoUrl !== e.newVideoUrl && (
                        <div className="space-y-0.5">
                          <p><span className="text-gray-400">Old video: </span>
                            {e.oldVideoUrl
                              ? <a href={e.oldVideoUrl} target="_blank" rel="noreferrer" className="text-rose-600 line-through hover:underline break-all">{e.oldVideoUrl}</a>
                              : <span className="text-gray-400">none</span>}
                          </p>
                          <p><span className="text-gray-400">New video: </span>
                            {e.newVideoUrl
                              ? <a href={e.newVideoUrl} target="_blank" rel="noreferrer" className="text-emerald-700 font-semibold hover:underline break-all">{e.newVideoUrl}</a>
                              : <span className="text-gray-400">removed</span>}
                          </p>
                        </div>
                      )}
                      {(e.removedFiles || []).map(f => (
                        <div key={f.key} className="flex items-center justify-between gap-2 bg-white rounded-lg px-2.5 py-1.5">
                          <span className="truncate"><span className="text-rose-600 font-semibold">Removed: </span>{f.name}</span>
                          <div className="flex gap-2 flex-shrink-0">
                            <DocBtn color="emerald" onClick={() => openInTab(`${base}/file?key=${encodeURIComponent(f.key)}&inline=1`, setError)}>View</DocBtn>
                            <DocBtn color="amber" onClick={() => openInTab(`${base}/file?key=${encodeURIComponent(f.key)}`, setError)}>Download</DocBtn>
                          </div>
                        </div>
                      ))}
                      {(e.addedFiles || []).map(f => (
                        <p key={f.key} className="truncate"><span className="text-emerald-700 font-semibold">Added: </span>{f.name}</p>
                      ))}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Hide / restore audit trail */}
            {(sub.hideLog || []).length > 0 && (
              <div className="border-t border-gray-100 pt-4">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Hide history</p>
                <ul className="space-y-1.5">
                  {sub.hideLog.map((h, i) => (
                    <li key={i} className="text-xs text-gray-600">
                      <span className={`font-semibold ${h.action === 'hide' ? 'text-rose-700' : 'text-indigo-700'}`}>
                        {h.action === 'hide' ? 'Hidden' : 'Restored'}
                      </span>
                      {' '}· {fmtDate(h.at)}{h.by ? ` · ${h.by.name || h.by.phoneNumber}` : ''}
                      {h.reason && <span className="block text-gray-500 pl-3">“{h.reason}”</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!sub.hidden && onHide && (
              <div className="border-t border-gray-100 pt-4 flex items-center justify-between gap-3 flex-wrap">
                <p className="text-xs text-gray-400">Wrong file, duplicate or otherwise not to be evaluated?</p>
                <button onClick={() => onHide(sub)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100">
                  <EyeOffIcon /> Hide paper
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ───────────────────────── WhatsApp notification settings ─────────────────────────
function NotifySettings({ showToast }) {
  const [recipients, setRecipients] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    apiFetch('/api/admin/settings').then(s => {
      setRecipients(s.testNotifyRecipients?.length ? s.testNotifyRecipients : [])
    }).catch(() => {})
  }, [])

  const addRow = () => setRecipients(r => [...r, { name: '', phone: '' }])
  const setRow = (i, key, val) => setRecipients(r => r.map((x, j) => j === i ? { ...x, [key]: val } : x))
  const removeRow = (i) => setRecipients(r => r.filter((_, j) => j !== i))

  const save = async () => {
    setSaving(true)
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          testNotifyRecipients: recipients.filter(r => r.phone.trim()),
        }),
      })
      showToast('Recipients saved')
    } catch (e) { showToast(e.message) } finally { setSaving(false) }
  }

  return (
    <section className="bg-white rounded-2xl shadow-sm p-5 mb-6">
      <h2 className="font-bold text-gray-900 mb-1">WhatsApp Notifications</h2>
      <p className="text-xs text-gray-400 mb-4">Template names are configured in <code className="bg-gray-100 px-1 rounded">server/.env</code>. When a student submits a test, the paper's assigned mentor is alerted on WhatsApp. The staff below are alerted <strong>only</strong> when no mentor is mapped to that level &amp; subject and the paper lands in the unassigned pool.</p>

      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-semibold text-gray-600">Staff recipients (notified only for unassigned papers)</label>
          <button onClick={addRow} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">+ Add member</button>
        </div>
        {recipients.length === 0 && <p className="text-xs text-gray-400">No recipients yet — add one above.</p>}
        <div className="space-y-2">
          {recipients.map((r, i) => (
            <div key={i} className="flex gap-2">
              <input value={r.name} onChange={e => setRow(i, 'name', e.target.value)} placeholder="Name"
                className="w-1/3 px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
              <input value={r.phone} onChange={e => setRow(i, 'phone', e.target.value)} placeholder="Phone e.g. 919876543210"
                className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400" />
              <button onClick={() => removeRow(i)} className="px-2 text-gray-400 hover:text-red-500">✕</button>
            </div>
          ))}
        </div>
      </div>

      <button onClick={save} disabled={saving}
        className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 disabled:bg-gray-300">
        {saving ? 'Saving…' : 'Save Notifications'}
      </button>
    </section>
  )
}

// ───────────────────────── mentor overdue-evaluation reminder ─────────────────────────
// Daily 09:00 IST WhatsApp nudge to mentors sitting on papers past the deadline.
// Settings live in Settings.mentorReminder; the run itself is server-side
// (services/mentorReminderService.js). Preview = dry run, sends nothing.
const RUN_STATUS = {
  'would-send':         ['Will be messaged',        'bg-indigo-100 text-indigo-700'],
  'sent':               ['Sent',                    'bg-emerald-100 text-emerald-700'],
  'failed':             ['Failed',                  'bg-red-100 text-red-700'],
  'already-sent-today': ['Already sent today',      'bg-gray-100 text-gray-600'],
  'skipped-not-mentor': ['Not a mentor — reassign', 'bg-amber-100 text-amber-700'],
}

function OverdueReminderSettings({ showToast }) {
  const [enabled, setEnabled] = useState(false)
  const [days, setDays] = useState('7')
  const [orig, setOrig] = useState({ enabled: false, days: '7' })
  const [lastRun, setLastRun] = useState(null)    // { at, summary }
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState('')            // 'preview' | 'send' | ''
  const [result, setResult] = useState(null)      // summary from the last preview / send

  const applySettings = (s) => {
    const mr = s?.mentorReminder || {}
    const e = !!mr.enabled
    const d = String(mr.overdueDays ?? 7)
    setEnabled(e); setDays(d); setOrig({ enabled: e, days: d })
    setLastRun(mr.lastRunAt ? { at: mr.lastRunAt, summary: mr.lastRunSummary || {} } : null)
  }
  useEffect(() => { apiFetch('/api/admin/settings').then(applySettings).catch(() => {}) }, [])

  const dirty = enabled !== orig.enabled || days !== orig.days
  const daysValid = /^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= 60

  const save = async () => {
    if (!daysValid) return showToast('Days must be a whole number between 1 and 60')
    setSaving(true)
    try {
      const s = await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ mentorReminder: { enabled, overdueDays: Number(days) } }),
      })
      applySettings(s)
      showToast('Reminder settings saved')
    } catch (e) { showToast(e.message) } finally { setSaving(false) }
  }

  const run = async (dryRun) => {
    if (!dryRun) {
      const n = result?.dryRun ? result.mentors.filter(m => m.status === 'would-send').length : null
      const msg = n != null
        ? `Send WhatsApp reminders now to ${n} mentor${n === 1 ? '' : 's'}?`
        : 'Send WhatsApp reminders now to every mentor with overdue papers?'
      if (!window.confirm(msg)) return
    }
    setBusy(dryRun ? 'preview' : 'send')
    try {
      const s = await apiFetch('/api/admin/test-submissions/reminders/run', {
        method: 'POST', body: JSON.stringify({ dryRun }),
      })
      setResult(s)
      if (!dryRun) {
        showToast(s.skippedReason ? `Not sent: ${s.skippedReason}` : `Sent ${s.sent} · failed ${s.failed}`)
        apiFetch('/api/admin/settings').then(applySettings).catch(() => {})
      }
    } catch (e) { showToast(e.message) } finally { setBusy('') }
  }

  const inp = 'w-24 px-3 py-2 text-sm border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400'
  const btn = 'px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed'

  return (
    <section className="bg-white rounded-2xl shadow-sm p-5 mb-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className="font-bold text-gray-900">Overdue Evaluation Reminder</h2>
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 cursor-pointer">
          <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
          {enabled ? 'On' : 'Off'}
        </label>
      </div>
      <p className="text-xs text-gray-400 mb-4">
        Every day at <strong>9:00 AM IST</strong>, each mentor holding at least one paper assigned more than the days below ago and still
        not evaluated gets <strong>one</strong> WhatsApp message with their pending and overdue counts. It repeats daily until nothing is
        overdue. No overdue papers → no message. Template name: <code className="bg-gray-100 px-1 rounded">WATI_MENTOR_OVERDUE_TEMPLATE</code> in <code className="bg-gray-100 px-1 rounded">server/.env</code>.
      </p>

      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Overdue after (days)</label>
          <input type="number" min="1" max="60" value={days} onChange={e => setDays(e.target.value)} className={inp} />
        </div>
        <button onClick={save} disabled={!dirty || saving || !daysValid}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 disabled:bg-gray-300">
          {saving ? 'Saving…' : 'Save Reminder Settings'}
        </button>
        {dirty && <span className="text-xs text-amber-600 pb-3">Unsaved changes</span>}
      </div>

      <p className="text-xs text-gray-500 mb-3">
        Last run: {lastRun
          ? `${fmtDate(lastRun.at)} · ${lastRun.summary.sent || 0} sent · ${lastRun.summary.failed || 0} failed · ${lastRun.summary.mentorsWithOverdue || 0} mentor(s) with ${lastRun.summary.overduePapers || 0} overdue paper(s)`
          : 'never'}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => run(true)} disabled={!!busy || dirty}
          className={`${btn} border border-gray-200 text-gray-700 hover:bg-gray-50`}>
          {busy === 'preview' ? 'Checking…' : '👁 Preview (sends nothing)'}
        </button>
        <button onClick={() => run(false)} disabled={!!busy || dirty}
          className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>
          {busy === 'send' ? 'Sending…' : '📤 Send now'}
        </button>
        {dirty && <span className="text-xs text-gray-400">Save your changes before previewing or sending.</span>}
      </div>

      {result && <ReminderRunResult result={result} />}
    </section>
  )
}

function ReminderRunResult({ result }) {
  const eligible = result.mentors.filter(m => m.status !== 'skipped-not-mentor')
  return (
    <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
      <p className="text-sm font-semibold text-gray-900">
        {result.dryRun ? 'Preview' : 'Result'} · {result.date} · deadline {result.overdueDays} days
      </p>
      <p className="text-xs text-gray-500 mt-0.5">
        {result.mentorsWithOverdue} mentor{result.mentorsWithOverdue === 1 ? '' : 's'} with {result.overduePapers} overdue paper{result.overduePapers === 1 ? '' : 's'}
        {result.dryRun
          ? ` · ${eligible.filter(m => m.status === 'would-send').length} would be messaged`
          : ` · ${result.sent} sent · ${result.failed} failed · ${result.alreadySent} already sent today`}
      </p>
      {!result.templateConfigured && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
          The WhatsApp template is not configured on the server, so real sends are skipped. Add <code>WATI_MENTOR_OVERDUE_TEMPLATE</code> to <code>server/.env</code>.
        </p>
      )}
      {result.skippedReason && (
        <p className="text-xs text-amber-700 mt-2">Skipped: {result.skippedReason}</p>
      )}
      {result.mentors.length > 0 && (
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-xs">
            <thead className="text-gray-500">
              <tr>
                <th className="text-left font-semibold px-2 py-1.5">Mentor</th>
                <th className="text-left font-semibold px-2 py-1.5">Phone</th>
                <th className="text-center font-semibold px-2 py-1.5">Pending</th>
                <th className="text-center font-semibold px-2 py-1.5">Overdue</th>
                <th className="text-center font-semibold px-2 py-1.5">Oldest</th>
                <th className="text-left font-semibold px-2 py-1.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {result.mentors.map(m => {
                const [label, cls] = RUN_STATUS[m.status] || [m.status, 'bg-gray-100 text-gray-600']
                return (
                  <tr key={m.mentorId} className="border-t border-gray-200/70">
                    <td className="px-2 py-1.5 text-gray-800 font-medium">{m.name || '—'}</td>
                    <td className="px-2 py-1.5 text-gray-500">{m.phone || '—'}</td>
                    <td className="px-2 py-1.5 text-center text-gray-700">{m.pending}</td>
                    <td className="px-2 py-1.5 text-center font-bold text-red-600">{m.overdue}</td>
                    <td className="px-2 py-1.5 text-center text-gray-700">{m.oldestDays}d</td>
                    <td className="px-2 py-1.5"><span className={`px-2 py-0.5 rounded-full font-semibold ${cls}`}>{label}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ───────────────────────── test timer: submit before time is up ─────────────────────────
// One switch for ALL students (Settings.testEarlySubmit). Off = the normal rule.
// Saves on click; the server checks it again on every early submission.
function EarlySubmitSettings({ showToast }) {
  const [state, setState] = useState(null)     // { enabled, changedAt, changedBy } once loaded
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    apiFetch('/api/admin/settings')
      .then(s => setState(s?.testEarlySubmit || { enabled: false }))
      .catch(e => setError(e.message || 'Could not load the setting'))
  }, [])

  const on = !!state?.enabled

  const toggle = async () => {
    const next = !on
    if (next && !window.confirm('Allow ALL students to submit their test before the timer ends? This stays on until you turn it off.')) return
    setSaving(true); setError('')
    try {
      const s = await apiFetch('/api/admin/settings', {
        method: 'PUT', body: JSON.stringify({ testEarlySubmit: { enabled: next } }),
      })
      // A server without this feature ignores the field — never show a switch that did nothing.
      if (s?.testEarlySubmit?.enabled !== next) throw new Error('Not saved — the server needs to be updated first')
      setState(s.testEarlySubmit)
      showToast(next ? 'All students can now submit before the timer ends' : 'Back to normal — submit only after the timer ends')
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  return (
    <section className="bg-white rounded-2xl shadow-sm p-5 mb-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className="font-bold text-gray-900">Allow submitting before the timer ends</h2>
        <button type="button" role="switch" aria-checked={on} aria-label="Allow submitting before the timer ends"
          onClick={toggle} disabled={!state || saving}
          className={`relative w-11 h-6 rounded-full flex-shrink-0 transition-colors disabled:opacity-50 ${on ? 'bg-indigo-600' : 'bg-gray-300'}`}>
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      <p className="text-xs text-gray-400 mb-4">
        Applies to all students and all test papers. Keep it off for the normal rule.
      </p>
      {state && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${on ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-gray-200 bg-gray-50 text-gray-600'}`}>
          <p className="font-semibold">
            {on ? 'On — students can submit at any time during the test' : 'Off — students can submit only after the timer ends'}
          </p>
          {state.changedAt && (
            <p className="text-xs mt-0.5">Last changed {fmtDate(state.changedAt)}{state.changedBy ? ` by ${state.changedBy}` : ''}</p>
          )}
        </div>
      )}
      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
    </section>
  )
}

// ───────────────────────── mentor → subject assignments ─────────────────────────
function MentorAssignments({ showToast }) {
  const [mentors, setMentors] = useState([])
  const [subjects, setSubjects] = useState([])
  const [loading, setLoading] = useState(true)

  const load = () => {
    Promise.all([
      apiFetch('/api/admin/mentors').then(d => d.mentors || []),
      apiFetch('/api/admin/subjects').then(d => d.subjects || []),
    ]).then(([m, s]) => { setMentors(m); setSubjects(s) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }
  useEffect(load, [])

  const subjectName = (id) => subjects.find(s => String(s._id) === String(id))?.name || 'Unknown'

  const saveMentor = async (mentorId, assignments) => {
    try {
      await apiFetch(`/api/admin/mentors/${mentorId}/assignments`, {
        method: 'PUT',
        body: JSON.stringify({ assignments }),
      })
      setMentors(ms => ms.map(m => m._id === mentorId ? { ...m, mentorAssignments: assignments } : m))
      showToast('Assignments saved')
    } catch (e) { showToast(e.message) }
  }

  // Even split: round-robin every subject (all levels) across all mentors.
  const evenSplit = async () => {
    if (!mentors.length) return showToast('No mentors found. Run createMentor.js first.')
    if (!window.confirm('Replace ALL mentor assignments with an even round-robin split of every subject?')) return
    const buckets = mentors.map(() => [])
    subjects.forEach((s, i) => { buckets[i % mentors.length].push({ level: s.level, subjectId: s._id }) })
    try {
      await Promise.all(mentors.map((m, i) =>
        apiFetch(`/api/admin/mentors/${m._id}/assignments`, { method: 'PUT', body: JSON.stringify({ assignments: buckets[i] }) })
      ))
      load()
      showToast('Subjects split evenly across mentors')
    } catch (e) { showToast(e.message) }
  }

  return (
    <section className="bg-white rounded-2xl shadow-sm p-5">
      <div className="flex items-center justify-between mb-1">
        <h2 className="font-bold text-gray-900">Mentor Assignments</h2>
        {mentors.length > 1 && (
          <button onClick={evenSplit} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">⚖ Even split</button>
        )}
      </div>
      <p className="text-xs text-gray-400 mb-4">A submission auto-routes to a mentor assigned to its level + subject (balanced by load). Mentors can also self-claim from the pool.</p>

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : !mentors.length ? (
        <p className="text-sm text-gray-500">No mentors yet. Create them with <code className="bg-gray-100 px-1 rounded">node scripts/createMentor.js</code>.</p>
      ) : (
        <div className="space-y-3">
          {mentors.map(m => (
            <MentorRow key={m._id} mentor={m} subjects={subjects} subjectName={subjectName}
              onSave={(assignments) => saveMentor(m._id, assignments)} />
          ))}
        </div>
      )}
    </section>
  )
}

function MentorRow({ mentor, subjects, subjectName, onSave }) {
  const [assignments, setAssignments] = useState(mentor.mentorAssignments || [])
  const [level, setLevel] = useState('')
  const [subjectId, setSubjectId] = useState('')

  const dirty = useMemo(
    () => JSON.stringify(assignments) !== JSON.stringify(mentor.mentorAssignments || []),
    [assignments, mentor.mentorAssignments]
  )
  const subjectsForLevel = subjects.filter(s => s.level === level)

  const add = () => {
    if (!level || !subjectId) return
    if (assignments.some(a => a.level === level && String(a.subjectId) === String(subjectId))) return
    setAssignments(a => [...a, { level, subjectId }])
    setSubjectId('')
  }
  const remove = (i) => setAssignments(a => a.filter((_, j) => j !== i))

  return (
    <div className="border border-gray-100 rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <div>
          <p className="font-semibold text-gray-900 text-sm">{mentor.name || 'Mentor'}</p>
          <p className="text-xs text-gray-400">{mentor.phoneNumber}</p>
        </div>
        {dirty && (
          <button onClick={() => onSave(assignments)}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Save</button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {assignments.length === 0 && <span className="text-xs text-gray-400">No subjects assigned</span>}
        {assignments.map((a, i) => (
          <span key={i} className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 text-xs font-medium px-2 py-1 rounded-lg">
            {a.level} · {subjectName(a.subjectId)}
            <button onClick={() => remove(i)} className="text-indigo-400 hover:text-red-500">✕</button>
          </span>
        ))}
      </div>

      <div className="flex gap-2">
        <select value={level} onChange={e => { setLevel(e.target.value); setSubjectId('') }}
          className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400">
          <option value="">Level…</option>
          {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
        <select value={subjectId} onChange={e => setSubjectId(e.target.value)} disabled={!level}
          className="flex-1 px-2 py-1.5 text-xs border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400 disabled:bg-gray-50">
          <option value="">Subject…</option>
          {subjectsForLevel.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
        <button onClick={add} disabled={!level || !subjectId}
          className="px-3 py-1.5 rounded-lg bg-gray-900 text-white text-xs font-semibold disabled:bg-gray-200 disabled:text-gray-400">Add</button>
      </div>
    </div>
  )
}
