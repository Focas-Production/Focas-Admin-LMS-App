import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiFetch } from '../../api'
import { CA_LEVELS, CA_GROUPS, groupLabel, ATTEMPT_MONTHS, upcomingAttempts } from '../../lib/ca'
import SlotEditorModal from '../../components/SlotEditorModal'
import { availabilityLabel, hasSlotAvailability } from '../../lib/rosterFilter'
import { TUTOR_DESIGNATIONS } from '../../lib/tutorDesignations'
import { usePrograms, programNames, programFilterOptions, CLASS_STATUSES, isClassStudent, classStatusByKey, STUDENT_STATUSES, studentStatusByKey } from '../../lib/programs'
import ParentContactModal from '../../components/ParentContactModal'
import { showPhone } from '../../lib/parentReport'
import { joinedMonthLabel } from '../../lib/joinedMonth'

function fmtDate(d) {
  if (!d) return '—'
  const date = new Date(d)
  const datePart = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  const timePart = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
  return `${datePart}, ${timePart}`
}

function AccessModal({ user, onClose, onUpdated }) {
  const [access,   setAccess]   = useState([])
  const [loading,  setLoading]  = useState(true)
  const [saving,   setSaving]   = useState(false)
  const [error,    setError]    = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editDate, setEditDate] = useState('')

  useEffect(() => {
    apiFetch(`/api/admin/users/${user._id}/access`)
      .then(d => setAccess(d.productAccess || []))
      .catch(() => setAccess([]))
      .finally(() => setLoading(false))
  }, [user._id])

  async function handleUpdateAccess(productId) {
    if (!editDate) return setError('Please select a date')
    setSaving(true); setError('')
    try {
      await apiFetch(`/api/admin/users/${user._id}/access/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({ expiresAt: new Date(editDate) }),
      })
      setEditingId(null)
      setEditDate('')
      setAccess(prev => prev.map(a =>
        a.productId === productId ? { ...a, expiresAt: new Date(editDate) } : a
      ))
      onUpdated?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-bold text-gray-900">Manage Access</h2>
            <p className="text-xs text-gray-400 mt-0.5">{user.name || user.phoneNumber}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 max-h-[65vh] overflow-y-auto">
          {loading ? (
            <div className="space-y-3">
              {[1,2,3].map(i => <div key={i} className="h-12 bg-gray-100 rounded-xl animate-pulse" />)}
            </div>
          ) : access.length === 0 ? (
            <div className="text-center py-12">
              <svg className="w-10 h-10 mx-auto mb-3 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20.354 15.354A9 9 0 015.646 5.646 9 9 0 1020.354 15.354z" />
              </svg>
              <p className="text-sm font-medium text-gray-400">No purchases yet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {access.map(a => {
                const isEditing = editingId === a.productId
                const expireDate = new Date(a.expiresAt)
                const isExpired = a.isExpired
                return (
                  <div key={a.productId} className={`p-4 rounded-xl border ${
                    isExpired ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900">{a.productName}</p>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Purchased on {fmtDate(a.purchaseDate)}
                        </p>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full flex-shrink-0 ${
                        isExpired ? 'bg-red-200 text-red-800' : 'bg-green-200 text-green-800'
                      }`}>
                        {isExpired ? 'Expired' : `${a.daysRemaining}d left`}
                      </span>
                    </div>
                    {!isEditing ? (
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm text-gray-600">
                          Expires: <span className="font-medium">{fmtDate(a.expiresAt)}</span>
                        </p>
                        <button onClick={() => {
                          setEditingId(a.productId)
                          setEditDate(expireDate.toISOString().split('T')[0])
                        }}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                          Edit
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input type="date" value={editDate} onChange={e => setEditDate(e.target.value)}
                          className="flex-1 px-3 py-2 text-sm border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                        <button onClick={() => handleUpdateAccess(a.productId)} disabled={saving}
                          className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50">
                          {saving ? 'Saving…' : 'Save'}
                        </button>
                        <button onClick={() => setEditingId(null)}
                          className="px-3 py-2 text-xs font-semibold text-gray-600 bg-gray-200 rounded-lg hover:bg-gray-300">
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          {error && <p className="text-sm text-red-500 mt-3">{error}</p>}
        </div>

        <div className="px-5 py-3 border-t flex justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

function AddUserModal({ onClose, onCreated }) {
  const [role,  setRole]  = useState('student')
  const [name,  setName]  = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error,  setError]  = useState('')

  async function handleSave() {
    if (phone.length !== 10) return setError('Enter a valid 10-digit phone number')
    setSaving(true); setError('')
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          role,
          name: name.trim(),
          phoneNumber: phone,
          email: email.trim(),
          notes: notes.trim(),
        }),
      })
      onCreated?.()
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-bold text-gray-900">Add User</h2>
            <p className="text-xs text-gray-400 mt-0.5">Role: {role === 'mentor' ? 'Mentor' : 'Student'} · Source: Custom</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Role</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
              {[['student', 'Student'], ['mentor', 'Mentor']].map(([val, label]) => (
                <button key={val} type="button" onClick={() => setRole(val)}
                  className={`py-2 text-sm font-semibold rounded-lg transition-colors ${
                    role === val ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                  {label}
                </button>
              ))}
            </div>
            {role === 'mentor' && (
              <p className="text-xs text-gray-400 mt-1.5">Logs in with this phone number (OTP) and gets the mentor panel. Assign their subjects later in Test Series → Mentor Assignments.</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Name</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder={role === 'mentor' ? 'Mentor name' : 'Student name'}
              className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Phone Number <span className="text-red-500">*</span></label>
            <div className="flex border border-gray-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500">
              <span className="flex items-center px-3 bg-gray-50 text-gray-500 text-sm border-r border-gray-200">+91</span>
              <input value={phone} type="tel" placeholder="10-digit mobile"
                onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="flex-1 px-3 py-2.5 text-sm outline-none" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Email <span className="text-gray-400 font-normal">(optional)</span></label>
            <input value={email} type="email" onChange={e => setEmail(e.target.value)} placeholder="you@example.com"
              className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Notes <span className="text-gray-400 font-normal">(optional)</span></label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Any note about this user…"
              className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 resize-none" />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>

        <div className="px-5 py-4 border-t flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving || phone.length !== 10}
            className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50">
            {saving ? 'Adding…' : role === 'mentor' ? 'Add Mentor' : 'Add User'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Per-student override for the AI similar-question monthly quota.
// Shows the tier their purchased products grant + this month's usage.
function AiLimitModal({ user, onClose, onUpdated }) {
  const [value,   setValue]   = useState('')   // '' ⇒ use the tier default
  const [quota,   setQuota]   = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  const [error,   setError]   = useState('')

  useEffect(() => {
    apiFetch(`/api/admin/users/${user._id}/ai-quota`)
      .then(d => {
        setQuota(d.quota)
        const lim = d.user?.aiGen?.monthlyLimit
        setValue(lim == null ? '' : String(lim))
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [user._id])

  async function save(next) {
    setSaving(true); setError('')
    try {
      await apiFetch(`/api/admin/users/${user._id}/ai-limit`, {
        method: 'PATCH',
        body: JSON.stringify({ monthlyLimit: next }),
      })
      onUpdated?.()
      onClose()
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  function handleSave() {
    if (value === '') return save(null)
    const n = Number(value)
    if (!Number.isInteger(n) || n < 0) return setError('Enter a whole number of 0 or more')
    save(n)
  }

  const TIER = { pro: 'bg-violet-100 text-violet-700', lite: 'bg-sky-100 text-sky-700' }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-bold text-gray-900">AI Generation Limit</h2>
            <p className="text-xs text-gray-400 mt-0.5">{user.name || user.phoneNumber}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {loading ? <p className="text-sm text-gray-400">Loading…</p> : (
            <>
              <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">Tier (from purchases)</span>
                  {quota?.tier
                    ? <span className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase ${TIER[quota.tier]}`}>{quota.tier}</span>
                    : <span className="text-xs text-gray-400">No AI access</span>}
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">Used this month ({quota?.month})</span>
                  <span className="font-semibold text-gray-800">{quota?.used ?? 0} / {quota?.limit ?? 0}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">Remaining</span>
                  <span className="font-semibold text-emerald-700">{quota?.remaining ?? 0}</span>
                </div>
              </div>

              {!quota?.tier && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  This student owns no product marked AI Lite/Pro, so they can't generate yet. Mark a product's AI tier on the Products page.
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Monthly limit override</label>
                <input type="number" min="0" value={value} onChange={e => setValue(e.target.value)}
                  placeholder="Leave blank to use the tier default"
                  className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-violet-400" />
                <p className="text-[11px] text-gray-400 mt-1">
                  Blank = use the {quota?.tier || 'tier'} limit from AI Question Bank settings. Set a higher number to extend this student only.
                </p>
              </div>

              {error && <p className="text-xs text-red-500">{error}</p>}

              <div className="flex justify-end gap-2">
                <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-lg">Cancel</button>
                <button onClick={handleSave} disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-lg disabled:opacity-50">
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}


// What a student is enrolled for — this is what scopes their Chapter Progress
// list. Two mutually exclusive ways to say it, because most students buy a whole
// group but some buy individual papers:
//   • Whole group      → every paper in Group 1 / Group 2 / both
//   • Specific subjects → exactly the papers picked, ignoring groups
// Keeping them exclusive means there's never a question of which one applies.
function CourseModal({ user, onClose, onUpdated }) {
  const [level,   setLevel]   = useState(user.caLevel || '')
  const [group,   setGroup]   = useState(user.caGroup || '')
  const [attempt, setAttempt] = useState(user.caAttempt || '')
  const [picked,  setPicked]  = useState(() => new Set((user.caSubjects || []).map(String)))
  const [mode,    setMode]    = useState((user.caSubjects || []).length ? 'subjects' : 'group')
  const [subjects, setSubjects] = useState(null)   // null = loading
  const [saving,  setSaving]  = useState(false)
  const [error,   setError]   = useState('')
  // Program = what they came for (Class, Workout Batch, …); several allowed.
  const programs = usePrograms()
  const [progIds, setProgIds] = useState(() => new Set(user.programs || []))   // program keys
  const [suggested, setSuggested] = useState([])    // program keys their purchases point at

  useEffect(() => {
    apiFetch('/api/admin/subjects')
      .then(d => setSubjects(d.subjects || []))
      .catch(() => setSubjects([]))
    apiFetch(`/api/admin/users/${user._id}/program-suggestions`)
      .then(d => setSuggested(d.suggested || []))
      .catch(() => setSuggested([]))
  }, [user._id])

  // Offered programs, plus any retired one this student still holds (so
  // saving never silently drops it).
  const programChoices = (programs || []).filter(p => p.active || (user.programs || []).includes(p.key))
  // Picking a second program is allowed (a class student can also join a
  // workout batch) but is easy to do by mistake, so it raises a toast. It
  // never blocks Save.
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)
  useEffect(() => () => clearTimeout(toastTimer.current), [])
  const pickPrograms = (next) => {
    if (next.size > 1 && progIds.size <= 1) {
      clearTimeout(toastTimer.current)
      setToast(`${programNames([...next], programs)} both selected — this student will show under each program. Save if that's right.`)
      toastTimer.current = setTimeout(() => setToast(''), 4000)
    }
    if (next.size <= 1) setToast('')
    setProgIds(next)
  }
  const toggleProgram = (id) => {
    const next = new Set(progIds)
    if (next.has(id)) next.delete(id); else next.add(id)
    pickPrograms(next)
  }
  const missingSuggestions = suggested.filter(id => !progIds.has(id))

  const hasGroups = level === 'Intermediate' || level === 'Final'
  const bySubjects = mode === 'subjects'
  // Papers are picked within the chosen level; with no level yet, offer them all
  // rather than an empty box the admin can't act on.
  const options = (subjects || []).filter(s => !level || s.level === level)

  // Sittings this student could be targeting, per the level's ICAI calendar.
  // A stored attempt that has slipped out of the rolling window (or into the
  // past) stays listed so reopening the modal doesn't silently drop it.
  const attemptOptions = (() => {
    // The last 12 months too: correcting a batch to a sitting already held
    // (e.g. the Foundation exam a student passed) is a normal fix.
    const opts = upcomingAttempts(level, 20, 12)
    if (attempt && !opts.includes(attempt)) opts.unshift(attempt)
    return opts
  })()

  // Switching level can invalidate the attempt (Final has no Jan/Sep sitting).
  const pickLevel = (l) => {
    const next = level === l ? '' : l
    setLevel(next)
    if (attempt && !(ATTEMPT_MONTHS[next] || []).includes(attempt.split(' ')[0])) setAttempt('')
  }

  const togglePick = (id) => setPicked(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  async function handleSave() {
    setSaving(true); setError('')
    try {
      await apiFetch(`/api/admin/users/${user._id}/course`, {
        method: 'PATCH',
        body: JSON.stringify({
          caLevel: level || null,
          caGroup: bySubjects || !hasGroups ? null : (group || null),
          caSubjects: bySubjects ? [...picked] : [],
          caAttempt: level ? (attempt || null) : null,
          // Only sent once the list has loaded, so a failed load can't wipe them.
          ...(programs ? { programs: [...progIds] } : {}),
        }),
      })
      onUpdated?.()
      onClose()
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }

  const Choice = ({ active, onClick, children }) => (
    <button onClick={onClick}
      className={`px-3 py-2 text-sm rounded-xl border transition-colors ${
        active ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-semibold' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
      {children}
    </button>
  )

  const summary = () => {
    if (!level && !bySubjects) return 'With no level set, Chapter Progress lists only the chapters this student has actually attended a class for.'
    if (bySubjects) {
      return picked.size
        ? `Chapter Progress will list only these ${picked.size} paper${picked.size !== 1 ? 's' : ''} — groups are ignored.`
        : 'Pick at least one paper, or switch to Whole group.'
    }
    if (hasGroups && !group) return `Chapter Progress will list every ${level} chapter. Pick a group to narrow it to that group's papers.`
    if (group === 'both') return `Chapter Progress will list every ${level} paper — both groups.`
    if (hasGroups) return `Chapter Progress will list ${level} ${groupLabel(group)} papers only.`
    return `Chapter Progress will list every ${level} chapter — this level has no groups.`
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[85vh] shadow-2xl overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b flex items-center justify-between flex-shrink-0">
          <div>
            <h2 className="font-bold text-gray-900">Enrollment</h2>
            <p className="text-xs text-gray-400 mt-0.5">{user.name || user.phoneNumber}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          {/* What they came for — Class, Workout Batch, … The list is fixed in
              server code (server/utils/programs.js). */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Program</p>
            {programs === null ? (
              <div className="h-9 w-48 bg-gray-100 rounded-xl animate-pulse" />
            ) : (
              <div className="flex flex-wrap gap-2">
                {programChoices.map(p => (
                  <Choice key={p.key} active={progIds.has(p.key)} onClick={() => toggleProgram(p.key)}>
                    {progIds.has(p.key) ? '✓ ' : ''}{p.name}{p.active ? '' : ' (retired)'}
                  </Choice>
                ))}
                {!programChoices.length && <p className="text-sm text-gray-400">Programs could not be loaded.</p>}
              </div>
            )}
            {missingSuggestions.length > 0 && programs && (
              <p className="text-[11px] text-amber-700 mt-1.5">
                From purchases: <b>{programNames(missingSuggestions, programs)}</b>{' '}
                <button onClick={() => pickPrograms(new Set([...progIds, ...missingSuggestions]))}
                  className="font-semibold text-indigo-600 hover:text-indigo-800 underline">add</button>
              </p>
            )}
            <p className="text-[11px] text-gray-400 mt-1.5">Pick every one that applies. Used to filter students on Live Classes, Chapter Progress and Progress.</p>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Level</p>
            <div className="flex flex-wrap gap-2">
              {CA_LEVELS.map(l => (
                <Choice key={l} active={level === l} onClick={() => pickLevel(l)}>{l}</Choice>
              ))}
            </div>
          </div>

          {/* Which ICAI sitting they're preparing for — Jan/May/Sep sittings for
              Foundation & Intermediate, May/Nov for Final. Optional. */}
          {level && (
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Attempt</p>
              <div className="flex flex-wrap gap-2">
                {attemptOptions.map(a => (
                  <Choice key={a} active={attempt === a} onClick={() => setAttempt(attempt === a ? '' : a)}>{a}</Choice>
                ))}
              </div>
              {/* Editing here corrects the current batch; it never resets progress. */}
              <p className="text-[11px] text-gray-400 mt-1.5">
                This only corrects the current batch — progress stays. For a student starting again (failed, re-joined),
                use <b>Start new attempt</b> on their Progress page.
              </p>
            </div>
          )}

          {/* One selector for the scope: a group (open-ended — picks up papers
              added to it later) or an explicit paper list. Same stored keys as
              before (caGroup vs caSubjects); this only merges the two questions
              into one row. */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Enrolled for</p>
            <div className="flex flex-wrap gap-2">
              {hasGroups ? (
                CA_GROUPS.map(g => (
                  <Choice key={g.value} active={!bySubjects && group === g.value}
                    onClick={() => { setMode('group'); setGroup(!bySubjects && group === g.value ? '' : g.value) }}>
                    {g.label}
                  </Choice>
                ))
              ) : (
                <Choice active={!bySubjects} onClick={() => setMode('group')}>Whole level</Choice>
              )}
              <Choice active={bySubjects} onClick={() => setMode('subjects')}>Specific subjects…</Choice>
            </div>
          </div>

          {bySubjects && (
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                Subjects {picked.size > 0 && <span className="text-indigo-600 normal-case">· {picked.size} selected</span>}
              </p>
              {subjects === null ? (
                <div className="space-y-1.5">{[1, 2, 3].map(i => <div key={i} className="h-9 bg-gray-100 rounded-lg animate-pulse" />)}</div>
              ) : !options.length ? (
                <p className="text-sm text-gray-400">No subjects{level ? ` in ${level}` : ''} yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {options.map(s => {
                    const on = picked.has(String(s._id))
                    return (
                      <button key={s._id} onClick={() => togglePick(String(s._id))}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors ${
                          on ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                        <span className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold flex-shrink-0 ${
                          on ? 'bg-indigo-600 text-white' : 'border border-gray-300 text-transparent'}`}>✓</span>
                        <span className={`text-sm flex-1 truncate ${on ? 'text-indigo-800 font-medium' : 'text-gray-700'}`}>{s.name}</span>
                        <span className="text-[10px] text-gray-400 flex-shrink-0">
                          {s.level}{s.group ? ` · ${s.group === 'group1' ? 'G1' : 'G2'}` : ''}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-gray-400 leading-relaxed">{summary()}</p>

          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="px-5 py-3 border-t flex justify-end gap-2 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={saving || (bySubjects && picked.size === 0)}
            className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      {toast && (
        <div role="status" onClick={e => e.stopPropagation()}
          className="fixed top-5 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-md px-4 py-2.5 rounded-xl shadow-lg text-sm text-center text-white bg-amber-600">
          {toast}
        </div>
      )}
    </div>
  )
}

function TestLimitModal({ user, onClose, onUpdated }) {
  const [value,   setValue]   = useState('')        // '' ⇒ use default
  const [dflt,    setDflt]    = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  const [error,   setError]   = useState('')

  useEffect(() => {
    apiFetch(`/api/admin/users/${user._id}`)
      .then(d => {
        setDflt(d.defaultTestAttemptLimit ?? 1)
        const lim = d.user?.testAttemptLimit
        setValue(lim == null ? '' : String(lim))
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [user._id])

  async function save(next) {
    setSaving(true); setError('')
    try {
      await apiFetch(`/api/admin/users/${user._id}/test-attempt-limit`, {
        method: 'PATCH',
        body: JSON.stringify({ testAttemptLimit: next }),
      })
      onUpdated?.()
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  function handleSave() {
    if (value === '') return save(null)
    const n = Number(value)
    if (!Number.isInteger(n) || n < 1) return setError('Enter a whole number of 1 or more')
    save(n)
  }

  const effective = value === '' ? dflt : Number(value) || dflt

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-bold text-gray-900">Test Series Limit</h2>
            <p className="text-xs text-gray-400 mt-0.5">{user.name || user.phoneNumber}</p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-gray-600">
            How many times this student may <strong>write &amp; submit each test paper</strong>.
            Leave blank to use the system default (<strong>{dflt}</strong>).
          </p>

          {loading ? (
            <div className="h-11 bg-gray-100 rounded-xl animate-pulse" />
          ) : (
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">Attempts per test</label>
              <input
                type="number" min="1" step="1" value={value}
                onChange={e => setValue(e.target.value.replace(/[^\d]/g, ''))}
                placeholder={`Default (${dflt})`}
                className="w-full px-3 py-2.5 text-sm border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500" />
              <p className="text-xs text-gray-400 mt-1.5">
                Effective limit: <span className="font-semibold text-gray-600">{effective}</span> attempt{effective !== 1 ? 's' : ''} per test
                {value === '' && ' (using default)'}
              </p>
            </div>
          )}

          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>

        <div className="px-5 py-4 border-t flex gap-2 justify-between items-center">
          <button onClick={() => { setValue(''); save(null) }} disabled={saving || loading}
            className="text-xs font-semibold text-gray-500 hover:text-gray-700 disabled:opacity-40">
            Reset to default
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving || loading}
              className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function GrantModal({ user, onClose, onGranted }) {
  const [products,  setProducts]  = useState([])
  const [selected,  setSelected]  = useState([])
  const [saving,    setSaving]    = useState(false)
  const [error,     setError]     = useState('')
  const [purchases, setPurchases] = useState([])

  useEffect(() => {
    apiFetch('/api/admin/products?limit=10000').then(d => setProducts(d.products || [])).catch(() => {})
    apiFetch(`/api/admin/users/${user._id}`).then(d => setPurchases(d.purchases || [])).catch(() => {})
  }, [user._id])

  function toggle(id) {
    setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  }

  async function handleGrant() {
    if (selected.length === 0) return setError('Select at least one product')
    setSaving(true); setError('')
    try {
      await apiFetch(`/api/admin/users/${user._id}/grant-access`, {
        method: 'POST',
        body: JSON.stringify({ productIds: selected }),
      })
      onGranted()
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const allCourses = [
    ...(user.access?.website?.courses  || []),
    ...(user.access?.shopify?.courses  || []),
    ...(user.access?.combo?.courses    || []),
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-bold text-gray-900">Grant Course Access</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {user.name || user.phoneNumber || user.email}
            </p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 max-h-[60vh] overflow-y-auto space-y-4">
          {/* Current access */}
          {allCourses.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Currently Enrolled</p>
              <div className="flex flex-wrap gap-1.5">
                {allCourses.map((c, i) => (
                  <span key={i} className="text-xs bg-green-100 text-green-700 px-2.5 py-1 rounded-full">{c}</span>
                ))}
              </div>
            </div>
          )}

          {/* Past purchases */}
          {purchases.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Purchase History ({purchases.length})</p>
              <div className="space-y-1">
                {purchases.map(p => (
                  <div key={p._id} className="flex items-center justify-between text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2">
                    <span>{(p.items || []).map(i => i.name).join(', ') || '—'}</span>
                    <span className="text-gray-400">{fmtDate(p.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Product selector */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Grant Access To</p>
            {products.length === 0 ? (
              <div className="text-sm text-gray-400 py-3">Loading products…</div>
            ) : (
              <div className="space-y-1.5">
                {products.map(p => (
                  <label key={p._id}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      selected.includes(p._id) ? 'border-indigo-300 bg-indigo-50' : 'border-gray-100 hover:border-gray-200 hover:bg-gray-50'
                    }`}>
                    <input type="checkbox" checked={selected.includes(p._id)} onChange={() => toggle(p._id)}
                      className="w-4 h-4 accent-indigo-600" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{p.name}</p>
                      {p.level && <p className="text-xs text-gray-400">{p.level}{p.category ? ` · ${p.category}` : ''}</p>}
                    </div>
                    {p.grants?.courses?.length > 0 && (
                      <span className="text-xs text-indigo-500 flex-shrink-0">
                        {p.grants.courses.join(', ')}
                      </span>
                    )}
                  </label>
                ))}
              </div>
            )}
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>

        <div className="px-5 py-4 border-t flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={handleGrant} disabled={saving || selected.length === 0}
            className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
            {saving
              ? <><svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg> Granting…</>
              : <>Grant Access ({selected.length})</>
            }
          </button>
        </div>
      </div>
    </div>
  )
}

function UserDetailDrawer({ user, onClose }) {
  const programs = usePrograms()
  const [purchases, setPurchases] = useState([])
  const [loading,   setLoading]   = useState(true)

  useEffect(() => {
    apiFetch(`/api/admin/users/${user._id}`)
      .then(d => setPurchases(d.purchases || []))
      .catch(() => setPurchases([]))
      .finally(() => setLoading(false))
  }, [user._id])

  const courses = [
    ...(user.access?.website?.courses || []),
    ...(user.access?.shopify?.courses || []),
    ...(user.access?.combo?.courses   || []),
  ]
  const role = user.isAdmin ? 'Admin' : (user.isMentor ? 'Mentor' : 'Student')

  const Row = ({ label, children }) => (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-gray-50">
      <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-0.5">{label}</span>
      <span className="text-sm text-gray-800 text-right break-words min-w-0">{children}</span>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="bg-white w-full max-w-md h-full shadow-2xl overflow-y-auto" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="px-5 py-4 border-b flex items-center justify-between sticky top-0 bg-white z-10">
          <h2 className="font-bold text-gray-900">User Details</h2>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4">
          {/* Identity */}
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center text-lg font-bold text-indigo-600 flex-shrink-0">
              {user.name?.[0]?.toUpperCase() || '?'}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-gray-900 truncate">{user.name || '—'}</p>
              <div className="flex items-center gap-1.5 mt-1">
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                  user.isAdmin ? 'bg-red-100 text-red-600' : user.isMentor ? 'bg-purple-100 text-purple-600' : 'bg-gray-100 text-gray-600'
                }`}>{role}</span>
                {user.source && (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 capitalize">{user.source}</span>
                )}
              </div>
            </div>
          </div>

          {/* Straight into the full report — the drawer is a summary, that page
              is the whole picture. */}
          {!user.isAdmin && !user.isMentor && (
            <Link to={`/admin/users/${user._id}/progress`}
              className="flex items-center justify-center gap-2 w-full mb-4 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              View full progress report
            </Link>
          )}

          {/* Notes */}
          <div className="mb-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Notes</p>
            <div className={`rounded-xl px-3 py-2.5 text-sm whitespace-pre-wrap break-words ${
              user.notes ? 'bg-amber-50 text-gray-700 border border-amber-100' : 'bg-gray-50 text-gray-400'
            }`}>
              {user.notes || 'No notes'}
            </div>
          </div>

          {/* Fields */}
          <div className="mb-4">
            <Row label="Phone">{user.phoneNumber || '—'}</Row>
            <Row label="Email">{user.email || '—'}</Row>
            <Row label="Role">{role}</Row>
            {!user.isAdmin && !user.isMentor && (
              <Row label="Enrolled for">
                {user.caSubjects?.length > 0
                  ? `${user.caLevel ? `${user.caLevel} · ` : ''}${user.caSubjects.length} specific subject${user.caSubjects.length !== 1 ? 's' : ''}${user.caAttempt ? ` · ${user.caAttempt}` : ''}`
                  : user.caLevel
                    ? `${user.caLevel}${user.caGroup ? ` · ${groupLabel(user.caGroup)}` : ''}${user.caAttempt ? ` · ${user.caAttempt}` : ''}`
                    : <span className="text-gray-400">Not set</span>}
              </Row>
            )}
            {!user.isAdmin && !user.isMentor && (
              <Row label="Program">
                {programNames(user.programs, programs) || <span className="text-gray-400">Not set</span>}
              </Row>
            )}
            {isClassStudent(user) && (
              <Row label="Class status">
                {classStatusByKey(user.classStatus)?.label || <span className="text-gray-400">Not set</span>}
              </Row>
            )}
            {isClassStudent(user) && (
              <Row label="Student status">
                {studentStatusByKey(user.studentStatus)?.label || <span className="text-gray-400">Not set</span>}
              </Row>
            )}
            {!user.isAdmin && !user.isMentor && (user.caLevel === 'Foundation' || user.parent?.phone) && (
              <Row label="Parent">
                {user.parent?.phone
                  ? `${user.parent.name ? `${user.parent.name} · ` : ''}${showPhone(user.parent.phone)}${[user.parent.reportsOff && 'reports off', user.parent.alertsOff && 'class alerts off'].filter(Boolean).map(t => ` (${t})`).join('')}`
                  : <span className="text-amber-600">Not set</span>}
              </Row>
            )}
            <Row label="Source"><span className="capitalize">{user.source || '—'}</span></Row>
            <Row label="Joined">{fmtDate(user.createdAt)}</Row>
            <Row label="Last Login">{user.activeSession?.lastLoginTime ? fmtDate(user.activeSession.lastLoginTime) : '—'}</Row>
            <Row label="Device">
              {user.activeSession
                ? `${user.activeSession.deviceName || '—'} (${user.activeSession.deviceType || '—'})`
                : 'Not logged in'}
            </Row>
            <Row label="Test Limit">{user.testAttemptLimit == null ? 'Default' : `${user.testAttemptLimit} / test`}</Row>
          </div>

          {/* Enrolled courses */}
          <div className="mb-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Enrolled Courses ({courses.length})</p>
            {courses.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {courses.map((c, i) => (
                  <span key={i} className="text-xs bg-green-100 text-green-700 px-2.5 py-1 rounded-full">{c}</span>
                ))}
              </div>
            ) : <p className="text-sm text-gray-400">None</p>}
          </div>

          {/* Purchases */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Purchase History</p>
            {loading ? (
              <div className="space-y-2">{[1,2].map(i => <div key={i} className="h-10 bg-gray-100 rounded-xl animate-pulse" />)}</div>
            ) : purchases.length > 0 ? (
              <div className="space-y-1.5">
                {purchases.map(p => (
                  <div key={p._id} className="flex items-center justify-between gap-2 text-xs bg-gray-50 rounded-lg px-3 py-2">
                    <span className="text-gray-700 truncate">{(p.items || []).map(i => i.name).join(', ') || '—'}</span>
                    <span className="text-gray-400 flex-shrink-0">{fmtDate(p.createdAt)}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-gray-400">No purchases</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

// What a mentor has taught and marked done, scoped to just their own subjects
// (classes they've hosted) — the same syllabus-progress data mentors see in
// their own portal, viewed read-only from the admin side.
// A button that opens a small menu of related actions (Grant + Manage access,
// Test limit + AI limit) — keeps each user row short. The menu is
// position:fixed so the table's horizontal scroll box can't clip it.
// items: [{ label, icon (svg path d), className, onClick }]
function MenuButton({ label, icon, className, items }) {
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)

  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [pos])

  function toggle() {
    if (pos) return setPos(null)
    const r = btnRef.current.getBoundingClientRect()
    const menuH = items.length * 36 + 12
    const top = r.bottom + 4 + menuH > window.innerHeight ? r.top - 4 - menuH : r.bottom + 4
    setPos({ top, left: r.left })
  }

  function pick(fn) { setPos(null); fn() }

  return (
    <>
      <button ref={btnRef} onClick={toggle}
        className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${className}`}>
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={icon} />
        </svg>
        {label}
        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} />
          <div className="fixed z-50 w-44 bg-white rounded-xl shadow-lg border border-gray-100 py-1"
            style={{ top: pos.top, left: pos.left }}>
            {items.map(it => (
              <button key={it.label} onClick={() => pick(it.onClick)}
                className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left ${it.className}`}>
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={it.icon} />
                </svg>
                {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

const ICON_PLUS     = 'M12 6v6m0 0v6m0-6h6m-6 0H6'
const ICON_CALENDAR = 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z'
const ICON_CHECK    = 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z'
const ICON_BOLT     = 'M13 10V3L4 14h7v7l9-11h-7z'

// Page numbers to show: always first + last, and two either side of the
// current page, with null marking a gap ("…").
function pageList(page, totalPages) {
  const out = []
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 2) out.push(p)
    else if (out[out.length - 1] !== null) out.push(null)
  }
  return out
}

function Pagination({ page, totalPages, total, pageSize, onPage, onPageSize }) {
  const from = (page - 1) * pageSize + 1
  const to   = Math.min(page * pageSize, total)
  const nav  = 'min-w-[2rem] h-8 px-2 text-sm rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
      <div className="flex items-center gap-3 text-sm text-gray-500">
        <span>Showing <b className="text-gray-800">{from}–{to}</b> of <b className="text-gray-800">{total}</b></span>
        <select value={pageSize} onChange={e => onPageSize(Number(e.target.value))}
          className="h-8 px-2 text-sm border border-gray-200 rounded-lg bg-white outline-none focus:ring-2 focus:ring-indigo-500">
          {[20, 50, 100].map(n => <option key={n} value={n}>{n} / page</option>)}
        </select>
      </div>
      <div className="flex items-center gap-1">
        <button className={nav} onClick={() => onPage(1)} disabled={page === 1} title="First page">«</button>
        <button className={nav} onClick={() => onPage(page - 1)} disabled={page === 1} title="Previous page">‹</button>
        {pageList(page, totalPages).map((p, i) => p === null
          ? <span key={`gap${i}`} className="px-1 text-gray-400">…</span>
          : <button key={p} onClick={() => onPage(p)}
              className={p === page
                ? 'min-w-[2rem] h-8 px-2 text-sm rounded-lg bg-indigo-600 text-white font-semibold'
                : nav}>{p}</button>
        )}
        <button className={nav} onClick={() => onPage(page + 1)} disabled={page === totalPages} title="Next page">›</button>
        <button className={nav} onClick={() => onPage(totalPages)} disabled={page === totalPages} title="Last page">»</button>
      </div>
    </div>
  )
}

const CHIP_TONES = {
  amber:   'bg-amber-100 text-amber-700',
  emerald: 'bg-emerald-100 text-emerald-700',
  gray:    'bg-gray-200 text-gray-700',
}

function FilterChip({ active, onClick, tone, children }) {
  return (
    <button onClick={onClick}
      className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
        active ? CHIP_TONES[tone] : 'text-gray-400 hover:bg-gray-100'}`}>
      {children}
    </button>
  )
}

const TAG_TONES = {
  teal:   'bg-teal-100 text-teal-700',
  indigo: 'bg-indigo-100 text-indigo-700',
  gray:   'bg-gray-200 text-gray-600',
  amber:  'bg-amber-100 text-amber-700',
}

function Tag({ tone, children }) {
  return <span className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-md whitespace-nowrap ${TAG_TONES[tone]}`}>{children}</span>
}

const timesLabel = (n) => `${n} time${n === 1 ? '' : 's'}`

// The plain-words tags under one chapter of the mentor syllabus modal.
function ChapterTags({ ch }) {
  const classes = ch.sessions || 0
  const times = ch.timesCompleted || 0
  return (
    <>
      {times > 0 && <Tag tone="teal">Completed {timesLabel(times)}</Tag>}
      {classes > 0 && <Tag tone="gray">Taught in {classes} class{classes === 1 ? '' : 'es'}</Tag>}
      {classes > 0 && times === 0 && <Tag tone="amber">Taught, not finished</Tag>}
      {classes === 0 && times > 0 && <Tag tone="gray">Marked done without a class</Tag>}
      {classes === 0 && times === 0 && <Tag tone="gray">Not taught yet</Tag>}
    </>
  )
}

function MentorSyllabusModal({ mentor, onClose }) {
  const [subjects, setSubjects] = useState(null)   // null = loading
  const [filter, setFilter] = useState('all')      // pending | done | all
  const [query, setQuery] = useState('')
  const [openIds, setOpenIds] = useState(() => new Set())
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    apiFetch(`/api/live-classes/manage/syllabus?mentorId=${mentor._id}`)
      .then(d => setSubjects(d.subjects || []))
      .catch(() => setSubjects([]))
  }, [mentor._id])

  const allChapters = (subjects || []).flatMap(s => s.chapters || [])
  const doneCount = allChapters.filter(c => c.completed).length
  const pendingCount = allChapters.length - doneCount

  const q = query.trim().toLowerCase()
  const visible = (subjects || [])
    .map(s => ({
      ...s,
      done: (s.chapters || []).filter(c => c.completed).length,
      total: (s.chapters || []).length,
      chapters: (s.chapters || []).filter(c =>
        (filter === 'all' || (filter === 'done' ? c.completed : !c.completed)) &&
        (!q || `${c.name} ${(c.units || []).map(u => u.name).join(' ')}`.toLowerCase().includes(q))),
    }))
    .filter(s => s.chapters.length)

  // Same rule as the student view: short lists stay flat, long ones collapse.
  const visibleCount = visible.reduce((n, s) => n + s.chapters.length, 0)
  const autoOpen = !!q || (!touched && visibleCount <= 15)
  const isOpen = (id) => autoOpen || openIds.has(id)
  const toggleOpen = (id) => {
    setOpenIds(prev => {
      const next = new Set(autoOpen ? visible.map(s => s._id) : prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
    setTouched(true)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] shadow-2xl overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b flex items-center justify-between flex-shrink-0">
          <div>
            <h2 className="font-bold text-gray-900">Syllabus Progress</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {mentor.name || mentor.phoneNumber}
              {subjects && allChapters.length > 0 && <span> · {doneCount}/{allChapters.length} chapters completed</span>}
            </p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100">
            <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {subjects && allChapters.length > 0 && (
          <div className="px-5 pt-3 flex items-center gap-2 flex-shrink-0 flex-wrap">
            <div className="flex gap-1.5">
              <FilterChip active={filter === 'pending'} onClick={() => setFilter('pending')} tone="amber">Not completed {pendingCount}</FilterChip>
              <FilterChip active={filter === 'done'} onClick={() => setFilter('done')} tone="emerald">Completed {doneCount}</FilterChip>
              <FilterChip active={filter === 'all'} onClick={() => setFilter('all')} tone="gray">All {allChapters.length}</FilterChip>
            </div>
            <input value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Search chapter or unit…"
              className="ml-auto text-xs px-3 py-1.5 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-400 w-48" />
          </div>
        )}

        {subjects && allChapters.length > 0 && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-gray-50 text-[11px] text-gray-500 leading-relaxed flex-shrink-0">
            <p><Tag tone="teal">Completed 2 times</Tag> the mentor finished this chapter in 2 separate classes (e.g. for 2 batches).</p>
            <p className="mt-1"><Tag tone="gray">Taught in 3 classes</Tag> how many classes this mentor held on the chapter.</p>
            <p className="mt-1"><Tag tone="amber">Taught, not finished</Tag> classes were held but the mentor never ticked it completed.</p>
          </div>
        )}

        <div className="px-5 py-4 overflow-y-auto">
          {subjects === null ? (
            <div className="space-y-3">{[1, 2, 3].map(i => <div key={i} className="h-12 bg-gray-100 rounded-xl animate-pulse" />)}</div>
          ) : !subjects.length ? (
            <div className="text-center py-12 text-gray-400">
              <p className="text-sm font-medium">No subjects yet</p>
              <p className="text-xs mt-1">This mentor hasn't hosted a class tied to a chapter yet.</p>
            </div>
          ) : !visible.length ? (
            <div className="text-center py-12 text-gray-400">
              <p className="text-sm font-medium">
                {q ? 'No match' : filter === 'pending' ? 'Nothing pending' : 'Nothing completed yet'}
              </p>
              <p className="text-xs mt-1">
                {q ? `Nothing here matches "${query.trim()}".`
                  : filter === 'pending' ? 'This mentor has marked every chapter completed.'
                  : 'This mentor hasn\'t marked any chapter completed yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map(subj => {
                const chapters = subj.chapters
                const open = isOpen(subj._id)
                const pct = subj.total ? Math.round((subj.done / subj.total) * 100) : 0
                return (
                  <div key={subj._id} className="border border-gray-100 rounded-xl overflow-hidden">
                    <button onClick={() => toggleOpen(subj._id)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50 transition-colors">
                      <span className="text-gray-300 text-xs w-3 flex-shrink-0">{open ? '▾' : '▸'}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">
                          {subj.name} <span className="text-gray-300 font-normal">· {subj.level}</span>
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="h-1.5 bg-gray-100 rounded-full flex-1 max-w-[160px] overflow-hidden">
                            <div className="h-full bg-teal-400 rounded-full transition-all" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[11px] text-gray-400 flex-shrink-0">{subj.done} of {subj.total} chapters done</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          <Tag tone="teal">Chapters completed: {subj.done}</Tag>
                          <Tag tone="indigo">Total completions: {subj.timesCompleted || 0}</Tag>
                          <Tag tone="gray">Classes taken: {subj.sessions || 0}</Tag>
                        </div>
                      </div>
                      {!open && (
                        <span className="text-[11px] text-gray-400 flex-shrink-0">
                          {chapters.length} {filter === 'pending' ? 'pending' : 'shown'}
                        </span>
                      )}
                    </button>

                    {open && (
                    <div className="px-3 pb-3 space-y-1.5">
                      {chapters.map(ch => (
                        <div key={ch._id} className={`rounded-lg border p-2.5 ${ch.completed ? 'bg-teal-50/50 border-teal-100' : 'bg-gray-50 border-gray-100'}`}>
                          <div className="flex items-center gap-2">
                            <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold flex-shrink-0 ${
                              ch.completed ? 'bg-teal-500 text-white' : 'bg-white border border-gray-300 text-transparent'}`}>✓</span>
                            <p className={`text-sm font-medium flex-1 truncate ${ch.completed ? 'text-teal-700' : 'text-gray-700'}`}>{ch.name}</p>
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1.5 pl-6">
                            <ChapterTags ch={ch} />
                          </div>
                          {(ch.units || []).length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-1.5 pl-6">
                              {ch.units.map(u => (
                                <span key={u._id} className={`text-[11px] px-2 py-0.5 rounded-md ${u.completed ? 'bg-teal-100 text-teal-800' : 'bg-gray-100 text-gray-500'}`}>
                                  {u.completed ? '✓' : '○'} {u.name}
                                  {u.timesCompleted > 0 && <b className="ml-1">· completed {timesLabel(u.timesCompleted)}</b>}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t flex justify-end flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Close</button>
        </div>
      </div>
    </div>
  )
}

// A Class student's status chip (class status / student status). Click →
// small menu (position:fixed, like MenuButton, so the table's scroll box can't
// clip it); picking saves at once. `field` = the User field, `path` = the PATCH
// endpoint suffix, `options` = the fixed list from lib/programs.js
// (key, label, className, dot), `label` = "Class status" / "Student status".
function StatusPicker({ user, field, path, options, label, onSaved }) {
  const [value,  setValue]  = useState(user[field] || '')
  const [saving, setSaving] = useState(false)
  const [pos,    setPos]    = useState(null)
  const btnRef = useRef(null)
  useEffect(() => { setValue(user[field] || '') }, [user, field])
  const current = options.find(o => o.key === value)

  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    const onKey = (e) => { if (e.key === 'Escape') close() }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [pos])

  function toggle(e) {
    e.stopPropagation()
    if (pos) return setPos(null)
    const r = btnRef.current.getBoundingClientRect()
    const menuH = (options.length + (current ? 2 : 1)) * 34 + 16
    const top = r.bottom + 4 + menuH > window.innerHeight ? r.top - 4 - menuH : r.bottom + 4
    setPos({ top, left: r.left })
  }

  async function pick(next) {
    setPos(null)
    if (next === value) return
    const before = value
    setValue(next)
    setSaving(true)
    try {
      await apiFetch(`/api/admin/users/${user._id}/${path}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next || null }),
      })
      onSaved?.()
    } catch (err) {
      setValue(before)
      alert(err?.message || `Could not save the ${label.toLowerCase()}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button ref={btnRef} type="button" onClick={toggle} disabled={saving}
        title={`${label}: ${current ? current.label : 'not set'} — click to change`}
        aria-haspopup="menu" aria-expanded={!!pos}
        className={`w-[8.5rem] inline-flex items-center gap-1.5 h-6 pl-2 pr-1.5 rounded-md border text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-60 disabled:cursor-wait ${
          current ? current.className : 'bg-white text-gray-400 border-dashed border-gray-300 hover:text-gray-600 hover:border-gray-400'}`}>
        {current
          ? <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${current.dot}`} />
          : <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 6v12m6-6H6" /></svg>}
        <span className="flex-1 text-left truncate">{current ? current.label : label}</span>
        <svg className="w-3 h-3 flex-shrink-0 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setPos(null) }} />
          <div role="menu" onClick={e => e.stopPropagation()}
            className="fixed z-50 w-48 bg-white rounded-xl shadow-lg border border-gray-100 py-1"
            style={{ top: pos.top, left: pos.left }}>
            <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">{label}</p>
            {options.map(o => (
              <button key={o.key} type="button" role="menuitemradio" aria-checked={o.key === value} onClick={() => pick(o.key)}
                className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left hover:bg-gray-50 ${o.key === value ? 'text-gray-900' : 'text-gray-600'}`}>
                <span className={`w-2 h-2 rounded-full ${o.dot}`} />
                <span className="flex-1">{o.label}</span>
                {o.key === value && (
                  <svg className="w-3.5 h-3.5 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </button>
            ))}
            {current && (
              <button type="button" role="menuitem" onClick={() => pick('')}
                className="w-full flex items-center gap-2 px-3 py-2 mt-1 border-t border-gray-100 text-xs font-semibold text-left text-gray-400 hover:bg-gray-50 hover:text-gray-600">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
                Clear
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}

export default function UsersPage() {
  const navigate = useNavigate()
  const [users,   setUsers]   = useState([])
  const [total,   setTotal]   = useState(0)
  const [page,    setPage]    = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search,  setSearch]  = useState('')
  const [role,    setRole]    = useState('')
  const [program, setProgram] = useState('')   // program key | 'none' | '' (any)
  const [classStatus, setClassStatus] = useState('')   // status key | 'none' | '' (any) — Class students only
  const [studentStatus, setStudentStatus] = useState('')   // same, for the student status
  const programs = usePrograms()
  const [level,   setLevel]   = useState('')
  const [batch,   setBatch]   = useState('')
  const [batches, setBatches] = useState([])
  const [joined,  setJoined]  = useState('')   // 'YYYY-MM' the current batch began | '' (any)
  const [joinedMonths, setJoinedMonths] = useState([])
  const [counts,  setCounts]  = useState(null)
  const [loading, setLoading] = useState(true)
  const [grantUser,    setGrantUser]    = useState(null)
  const [accessUser,   setAccessUser]   = useState(null)
  const [limitUser,    setLimitUser]    = useState(null)
  const [aiLimitUser,  setAiLimitUser]  = useState(null)
  const [addingUser,   setAddingUser]   = useState(false)
  const [detailUser,   setDetailUser]   = useState(null)
  const [syllabusMentor, setSyllabusMentor] = useState(null)
  const [courseUser,     setCourseUser]     = useState(null)
  const [parentUser,     setParentUser]     = useState(null)
  const [slotUser,       setSlotUser]       = useState(null)

  function load() {
    setLoading(true)
    const query = new URLSearchParams({
      page, limit: pageSize,
      ...(search && { search }), ...(role && { role }), ...(program && { program }),
      ...(level && { level }), ...(batch && { batch }), ...(joined && { joined }), ...(classStatus && { classStatus }), ...(studentStatus && { studentStatus }),
    })
    apiFetch(`/api/admin/users?${query}`)
      .then(d => { setUsers(d.users || []); setTotal(d.pagination?.total || 0); setCounts(d.counts || null); setBatches(d.batches || []); setJoinedMonths(d.joinedMonths || []) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [page, pageSize, search, role, program, level, batch, joined, classStatus, studentStatus])
  // AdminLayout's <main> is the scroller — jump back to the top on a new page.
  useEffect(() => { document.querySelector('main')?.scrollTo({ top: 0 }) }, [page, pageSize])

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Users</h1>
          <p className="text-gray-400 text-sm mt-0.5">{total} {role ? `${role}${total !== 1 ? 's' : ''}` : 'total users'}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <svg className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input type="text" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search users..." className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 w-56" />
          </div>
          <button onClick={() => setAddingUser(true)}
            className="flex items-center gap-1.5 text-sm font-semibold text-white bg-indigo-600 px-4 py-2 rounded-xl hover:bg-indigo-700 transition-colors whitespace-nowrap">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
            Add User
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { key: '',        label: 'All users', count: counts?.all },
          { key: 'student', label: 'Students',  count: counts?.student },
          { key: 'mentor',  label: 'Mentors',   count: counts?.mentor },
          { key: 'admin',   label: 'Admins',    count: counts?.admin },
        ].map(o => (
          <button key={o.key || 'all'} onClick={() => { setRole(o.key); setPage(1) }}
            className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
              role === o.key ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}>
            {o.label}{o.count != null ? ` · ${o.count}` : ''}
          </button>
        ))}
        {/* A batch belongs to a level, so changing level clears the batch. */}
        <select value={level} onChange={e => { setLevel(e.target.value); setBatch(''); setJoined(''); setPage(1) }}
          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border outline-none focus:ring-2 focus:ring-indigo-400 ${
            level ? 'bg-indigo-50 text-indigo-700 border-indigo-400' : 'bg-white text-gray-600 border-gray-200'}`}>
          <option value="">All levels</option>
          {CA_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
          <option value="none">Level not set</option>
        </select>
        {/* Program narrows the list and every chip count above. */}
        <select value={program} onChange={e => { setProgram(e.target.value); setPage(1) }}
          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border outline-none focus:ring-2 focus:ring-indigo-400 ${
            program ? 'bg-indigo-50 text-indigo-700 border-indigo-400' : 'bg-white text-gray-600 border-gray-200'}`}>
          <option value="">Any program</option>
          {programFilterOptions(programs).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select value={batch} onChange={e => { setBatch(e.target.value); setJoined(''); setPage(1) }}
          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border outline-none focus:ring-2 focus:ring-indigo-400 ${
            batch ? 'bg-indigo-50 text-indigo-700 border-indigo-400' : 'bg-white text-gray-600 border-gray-200'}`}>
          <option value="">All batches</option>
          {batches.map(b => <option key={b} value={b}>{b}</option>)}
          <option value="none">Batch not set</option>
        </select>
        {/* Joined = the month the student's current batch began — splits one
            sitting (e.g. Foundation · May 2028) into intakes. */}
        <select value={joined} onChange={e => { setJoined(e.target.value); setPage(1) }}
          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border outline-none focus:ring-2 focus:ring-indigo-400 ${
            joined ? 'bg-indigo-50 text-indigo-700 border-indigo-400' : 'bg-white text-gray-600 border-gray-200'}`}>
          <option value="">Any joined month</option>
          {joinedMonths.map(m => <option key={m} value={m}>{joinedMonthLabel(m)}</option>)}
          {joined && !joinedMonths.includes(joined) && <option value={joined}>{joinedMonthLabel(joined)}</option>}
        </select>
        {/* Class status only exists on Class students, so any pick here
            narrows the list to them. */}
        <select value={classStatus} onChange={e => { setClassStatus(e.target.value); setPage(1) }}
          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border outline-none focus:ring-2 focus:ring-indigo-400 ${
            classStatus ? 'bg-indigo-50 text-indigo-700 border-indigo-400' : 'bg-white text-gray-600 border-gray-200'}`}>
          <option value="">Any class status</option>
          {CLASS_STATUSES.map(st => <option key={st.key} value={st.key}>Class · {st.label}</option>)}
          <option value="none">Class · status not set</option>
        </select>
        <select value={studentStatus} onChange={e => { setStudentStatus(e.target.value); setPage(1) }}
          className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border outline-none focus:ring-2 focus:ring-indigo-400 ${
            studentStatus ? 'bg-indigo-50 text-indigo-700 border-indigo-400' : 'bg-white text-gray-600 border-gray-200'}`}>
          <option value="">Any student status</option>
          {STUDENT_STATUSES.map(st => <option key={st.key} value={st.key}>{st.label}</option>)}
          <option value="none">Student status not set</option>
        </select>
        {(program || level || batch || joined || classStatus || studentStatus || search) && (
          <button onClick={() => { setProgram(''); setLevel(''); setBatch(''); setJoined(''); setClassStatus(''); setStudentStatus(''); setSearch(''); setPage(1) }}
            className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg text-gray-500 border border-gray-200 bg-white hover:bg-gray-50 hover:text-gray-700 transition-colors">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
            </svg>
            Clear
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl shadow-sm overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-xs font-semibold text-gray-400 uppercase tracking-wide">
              <th className="text-left px-5 py-3.5">Name</th>
              <th className="text-left px-5 py-3.5">Phone</th>
              <th className="text-left px-5 py-3.5">Role</th>
              <th className="text-left px-5 py-3.5">Status</th>
              <th className="text-left px-5 py-3.5">Joined</th>
              <th className="px-5 py-3.5" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array(8).fill(0).map((_, i) => (
                <tr key={i} className="border-b border-gray-50">
                  {Array(6).fill(0).map((_, j) => (
                    <td key={j} className="px-5 py-3.5"><div className="h-4 bg-gray-100 rounded animate-pulse w-24" /></td>
                  ))}
                </tr>
              ))
            ) : users.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-gray-400">No users found</td></tr>
            ) : users.map(u => {
              return (
                <tr key={u._id} onClick={() => setDetailUser(u)}
                  className="border-b border-gray-50 hover:bg-gray-50 transition-colors cursor-pointer">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-indigo-100 flex items-center justify-center text-xs font-bold text-indigo-600 flex-shrink-0">
                        {u.name?.[0]?.toUpperCase() || '?'}
                      </div>
                      <span className="font-medium text-gray-900">{u.name || '—'}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-gray-600">{u.phoneNumber || '—'}</td>
                  <td className="px-5 py-3.5 select-none">
                    {/* Role + what they came for on one line, enrollment under it. */}
                    <div className="flex flex-wrap items-center gap-1">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                        u.isAdmin ? 'bg-red-100 text-red-600' : u.isMentor ? 'bg-purple-100 text-purple-600' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {u.isAdmin ? 'Admin' : u.isMentor ? 'Mentor' : 'Student'}
                      </span>
                      {!u.isAdmin && !u.isMentor && (programs || []).filter(p => (u.programs || []).includes(p.key)).map(p => (
                        <span key={p.key} className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                          {p.name}
                        </span>
                      ))}
                    </div>
                    {!u.isAdmin && !u.isMentor && (u.caLevel || u.caSubjects?.length > 0) && (
                      <p className="text-[11px] text-gray-500 mt-1.5">
                        {u.caLevel}
                        {u.caSubjects?.length > 0
                          ? `${u.caLevel ? ' · ' : ''}${u.caSubjects.length} subject${u.caSubjects.length !== 1 ? 's' : ''}`
                          : u.caGroup ? ` · ${groupLabel(u.caGroup)}` : ''}
                        {u.caAttempt ? ` · ${u.caAttempt}` : ''}
                      </p>
                    )}
                  </td>
                  {/* Class + student status — Class students only. */}
                  <td className="px-5 py-3.5 select-none" onClick={e => e.stopPropagation()}>
                    {isClassStudent(u) ? (
                      <div className="flex flex-col items-start gap-1.5">
                        <StatusPicker user={u} field="classStatus" path="class-status" options={CLASS_STATUSES}
                          label="Class status" onSaved={load} />
                        <StatusPicker user={u} field="studentStatus" path="student-status" options={STUDENT_STATUSES}
                          label="Student status" onSaved={load} />
                      </div>
                    ) : u.isMentor ? (
                      // Pay grade — decides the hourly rate in the Action Center's cost-per-student check.
                      <StatusPicker user={u} field="tutorDesignation" path="tutor-designation" options={TUTOR_DESIGNATIONS}
                        label="Tutor designation" onSaved={load} />
                    ) : (
                      <span className="text-gray-300" title={u.isAdmin ? '' : 'Only Class students have a status — tick Class in Course → Program'}>—</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-gray-400 text-xs">{fmtDate(u.createdAt)}</td>
                  <td className="px-5 py-3.5" onClick={e => e.stopPropagation()}>
                    {u.isMentor ? (
                      <button onClick={() => setSyllabusMentor(u)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-teal-600 bg-teal-50 px-3 py-1.5 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap">
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                        </svg>
                        Syllabus
                      </button>
                    ) : !u.isAdmin && (
                      <div className="flex items-center gap-2">
                        <button onClick={() => setCourseUser(u)}
                          className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 px-3 py-1.5 rounded-lg hover:bg-indigo-100 transition-colors whitespace-nowrap">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                          </svg>
                          Course
                        </button>
                        {/* Slot availability: which of the 4 slots, on weekdays /
                            weekends — the button wears the summary once set. */}
                        <button onClick={() => setSlotUser(u)}
                          title={hasSlotAvailability(u)
                            ? `Slot availability: ${availabilityLabel(u)} — change which slots and days suit this student`
                            : 'No slot availability set yet — pick which of the four slots suit this student, on weekdays and weekends'}
                          className={`w-40 flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                            hasSlotAvailability(u)
                              ? 'text-sky-600 bg-sky-50 hover:bg-sky-100'
                              : 'text-gray-400 bg-gray-50 hover:bg-sky-50 hover:text-sky-600'}`}>
                          {/* Fixed width so the buttons after it line up on
                              every row; long labels truncate, title has it all. */}
                          <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          <span className="truncate">{hasSlotAvailability(u) ? availabilityLabel(u) : 'Slot'}</span>
                        </button>
                        <button onClick={() => navigate(`/admin/users/${u._id}/progress`)}
                          title="Full progress report — syllabus, attendance, test marks, lectures"
                          className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                          </svg>
                          Progress
                        </button>
                        <MenuButton label="Access" icon={ICON_CALENDAR}
                          className="text-blue-600 bg-blue-50 hover:bg-blue-100"
                          items={[
                            { label: 'Grant course',  icon: ICON_PLUS,     className: 'text-indigo-600 hover:bg-indigo-50', onClick: () => setGrantUser(u) },
                            { label: 'Manage access', icon: ICON_CALENDAR, className: 'text-blue-600 hover:bg-blue-50',     onClick: () => setAccessUser(u) },
                          ]} />
                        <MenuButton label="Limit" icon={ICON_CHECK}
                          className="text-amber-600 bg-amber-50 hover:bg-amber-100"
                          items={[
                            { label: 'Test limit', icon: ICON_CHECK, className: 'text-amber-600 hover:bg-amber-50',   onClick: () => setLimitUser(u) },
                            { label: 'AI limit',   icon: ICON_BOLT,  className: 'text-violet-600 hover:bg-violet-50', onClick: () => setAiLimitUser(u) },
                          ]} />
                        {/* Foundation students are school children — their
                            parent gets a weekly + monthly WhatsApp report. */}
                        {(u.caLevel === 'Foundation' || u.parent?.phone) && (
                          <button onClick={() => setParentUser(u)}
                            title={u.parent?.phone ? `Parent WhatsApp: ${showPhone(u.parent.phone)}${[u.parent.reportsOff && 'reports off', u.parent.alertsOff && 'class alerts off'].filter(Boolean).map(t => ` (${t})`).join('')}` : 'No parent WhatsApp number yet — add one for reports and class alerts'}
                            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                              u.parent?.phone && !(u.parent.reportsOff && u.parent.alertsOff)
                                ? 'text-rose-600 bg-rose-50 hover:bg-rose-100'
                                : 'text-amber-700 bg-amber-50 hover:bg-amber-100'}`}>
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                            {u.parent?.phone ? 'Parent' : 'Add parent'}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

      </div>

      {total > 0 && (
        <Pagination page={page} totalPages={totalPages} total={total} pageSize={pageSize}
          onPage={setPage}
          onPageSize={n => { setPageSize(n); setPage(1) }} />
      )}

      {grantUser && (
        <GrantModal
          user={grantUser}
          onClose={() => setGrantUser(null)}
          onGranted={load}
        />
      )}

      {accessUser && (
        <AccessModal
          user={accessUser}
          onClose={() => setAccessUser(null)}
          onUpdated={load}
        />
      )}

      {limitUser && (
        <TestLimitModal
          user={limitUser}
          onClose={() => setLimitUser(null)}
          onUpdated={load}
        />
      )}

      {aiLimitUser && (
        <AiLimitModal
          user={aiLimitUser}
          onClose={() => setAiLimitUser(null)}
          onUpdated={load}
        />
      )}

      {addingUser && (
        <AddUserModal
          onClose={() => setAddingUser(false)}
          onCreated={() => { setPage(1); load() }}
        />
      )}

      {detailUser && (
        <UserDetailDrawer
          user={detailUser}
          onClose={() => setDetailUser(null)}
        />
      )}

      {syllabusMentor && (
        <MentorSyllabusModal
          mentor={syllabusMentor}
          onClose={() => setSyllabusMentor(null)}
        />
      )}

      {courseUser && (
        <CourseModal
          user={courseUser}
          onClose={() => setCourseUser(null)}
          onUpdated={load}
        />
      )}

      {parentUser && (
        <ParentContactModal
          student={parentUser}
          onClose={() => setParentUser(null)}
          onSaved={load}
        />
      )}

      {slotUser && (
        <SlotEditorModal
          student={slotUser}
          onSaved={() => { setSlotUser(null); load() }}
          onClose={() => setSlotUser(null)}
        />
      )}
    </div>
  )
}
