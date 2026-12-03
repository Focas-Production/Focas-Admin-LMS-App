// Zoho-style advanced filtering for the scheduler's student roster.
//
// A filter is a list of condition rows, ANDed:
//   { id, field, op, value }
// The value shape depends on the field's kind:
//   text    → string
//   date    → { days } | { date } | { from, to }        (per operator)
//   enum    → array of option keys
//   subject → array of subjectId strings (any/all/none of them)
//   enrolled → { keys, subjectIds }  keys are ENROLMENT_OPTIONS; subjectIds narrow 'subjects'
//   program → array of program keys ('class', 'workout' — lib/programs.js)
//   slot    → { slot, days }        days '' = on any day | 'weekdays' | 'weekends'
//   chapter → { subjectId, chapterId, unitId }   (the operator names the status)
//   subjectProgress → { subjectId, percent, min, max }  one paper's % topics done
//            (the report's number); the per-student % arrives via
//            ctx.subjectProgress[subjectId] = Map(userId → { done, total, percent })
//            from /api/admin/subject-progress, and like a chapter row it
//            doesn't filter until that has landed
//
// Program options come from the server's fixed list, via ctx.programs.
//
// Everything here is pure: the async part (where every student stands on a
// chapter — the /api/admin/syllabus-completion buckets, { done, attended,
// allotted } sets) arrives via ctx.chapterSets, keyed by chapterConditionKey().
// A chapter condition whose buckets haven't landed yet is "not ready" and must
// not hide anyone — the board keeps students visible and shows a "checking…"
// note instead.

import { upcomingAttempts } from './ca'
import { CLASS_STATUSES, STUDENT_STATUSES, isClassStudent } from './programs'
import { joinedMonthLabel } from './joinedMonth'

export const CA_LEVELS = ['Foundation', 'Intermediate', 'Final']

// Every sitting a student could currently be targeting, across all levels,
// in calendar order — the union of the Jan/May/Sep and May/Nov windows. Built
// once per page load, so the list rolls forward with the ICAI calendar.
const ATTEMPT_MONTH_INDEX = { Jan: 0, May: 4, Sep: 8, Nov: 10 }
const ATTEMPT_OPTIONS = [...new Set([...upcomingAttempts('Intermediate'), ...upcomingAttempts('Final')])]
  .sort((a, b) => {
    const [ma, ya] = a.split(' '), [mb, yb] = b.split(' ')
    return (Number(ya) * 12 + ATTEMPT_MONTH_INDEX[ma]) - (Number(yb) * 12 + ATTEMPT_MONTH_INDEX[mb])
  })
  .map(a => ({ key: a, label: a }))

// The scheduler's four fixed periods, numbered 1–4 the way the tutoring sheet
// writes them ("Weekdays 1,4"). Keys mirror SLOTS in SchedulerBoard and the
// User model's enum; the order here is the day's order. Names are the time
// range itself so a class title reads "Room 1 · Track 1 — 6–9 AM Slot".
export const SLOT_OPTIONS = [
  { key: 'm1', num: 1, name: '6–9 AM Slot' },
  { key: 'm2', num: 2, name: '10 AM–1 PM Slot' },
  { key: 'af', num: 3, name: '2–5 PM Slot' },
  { key: 'ev', num: 4, name: '7–10 PM Slot' },
].map(o => ({ ...o, label: `Slot ${o.num} · ${o.name}` }))
export const SLOT_KEYS = SLOT_OPTIONS.map(o => o.key)
export const SLOT_NUM = Object.fromEntries(SLOT_OPTIONS.map(o => [o.key, o.num]))

// Availability is kept per day type — Mon–Fri and Sat–Sun — because a student
// comes on weekdays only, weekends only, or all seven days.
export const DAY_TYPES = [
  { key: 'weekdays', label: 'Weekdays', long: 'Weekdays (Mon–Fri)', short: 'Wkdy' },
  { key: 'weekends', label: 'Weekends', long: 'Weekends (Sat–Sun)', short: 'Wknd' },
]
export const dayTypeOf = (date) => {
  const d = new Date(date).getDay()
  return d === 0 || d === 6 ? 'weekends' : 'weekdays'
}

// The slots this student can attend on one day type, in slot order.
export function availableSlots(student, dayType) {
  const list = student?.slotAvailability?.[dayType] || []
  return SLOT_KEYS.filter(k => list.includes(k))
}
export const hasSlotAvailability = (student) =>
  availableSlots(student, 'weekdays').length > 0 || availableSlots(student, 'weekends').length > 0

// Can this student attend `slotKey` on `date`? Availability nobody has set
// yet is "unknown" rather than "no" — true — so the scheduler only fades cells
// when it actually knows better.
export function isAvailableFor(student, date, slotKey) {
  if (!hasSlotAvailability(student)) return true
  return availableSlots(student, dayTypeOf(date)).includes(slotKey)
}

// Which days the student comes on: 'weekdays' | 'weekends' | 'both' | null.
export function classDaysOf(student) {
  const wd = availableSlots(student, 'weekdays').length > 0
  const we = availableSlots(student, 'weekends').length > 0
  return wd && we ? 'both' : wd ? 'weekdays' : we ? 'weekends' : null
}

// Compact "All days 1,4" / "Wkdy 1,4 · Wknd 2" for chips and tooltips; null
// when nothing is set.
export function availabilityLabel(student) {
  const nums = (dayType) => availableSlots(student, dayType).map(k => SLOT_NUM[k]).join(',')
  const wd = nums('weekdays'), we = nums('weekends')
  if (!wd && !we) return null
  if (wd === we) return `All days ${wd}`
  return [wd && `Wkdy ${wd}`, we && `Wknd ${we}`].filter(Boolean).join(' · ')
}

// Does this student's enrollment cover this paper? Mirrors the server's scoping
// (utils/studentSyllabus.js subjectInScope): an explicit paper list is exact,
// otherwise level + group decide, and a paper with no group assigned yet counts
// for everyone in the level. Students with nothing set match no subject.
export function studiesSubject(student, subject) {
  const picked = (student.caSubjects || []).map(String)
  if (picked.length) return picked.includes(String(subject._id))
  if (!student.caLevel || student.caLevel !== subject.level) return false
  if (!student.caGroup || student.caGroup === 'both') return true
  return !subject.group || subject.group === student.caGroup
}

// What a student is enrolled for, as one key — the same choice the Users page's
// Enrollment modal makes. An explicit paper list wins over the group. A level
// with no group picked (Foundation has none) covers every paper in it, which is
// the scope "both groups" gives, so it counts as 'both'.
export const ENROLMENT_OPTIONS = [
  { key: 'group1',   label: 'Group 1' },
  { key: 'group2',   label: 'Group 2' },
  { key: 'both',     label: 'Both groups' },
  { key: 'subjects', label: 'Specific subjects' },
  { key: 'none',     label: 'Nothing yet' },
]
export function enrolmentOf(student) {
  if ((student.caSubjects || []).length) return 'subjects'
  if (!student.caLevel) return 'none'
  return student.caGroup === 'group1' || student.caGroup === 'group2' ? student.caGroup : 'both'
}

const TEXT_OPS = [
  { key: 'contains',     label: 'contains' },
  { key: 'not_contains', label: "doesn't contain" },
  { key: 'is',           label: 'is' },
  { key: 'isnt',         label: "isn't" },
  { key: 'starts',       label: 'starts with' },
  { key: 'empty',        label: 'is empty' },
  { key: 'not_empty',    label: 'is not empty' },
]
const DATE_OPS = [
  { key: 'last',    label: 'in the last' },
  { key: 'before',  label: 'before' },
  { key: 'after',   label: 'on or after' },
  { key: 'between', label: 'between' },
]
const ENUM_OPS = [
  { key: 'is',      label: 'is' },
  { key: 'isnt',    label: "isn't" },
  { key: 'not_set', label: 'is not set' },
]

// Ordered picker entries. `get` reads the raw value off the student where the
// field is a straight property; richer kinds evaluate in evalCondition.
export const FIELD_DEFS = [
  { key: 'name',       label: 'Name',            kind: 'text',    get: s => s.name },
  { key: 'phone',      label: 'Phone',           kind: 'text',    get: s => s.phoneNumber },
  { key: 'email',      label: 'Email',           kind: 'text',    get: s => s.email },
  { key: 'joined',     label: 'Joining date',    kind: 'date',    get: s => s.createdAt, ops: DATE_OPS },
  { key: 'lastLogin',  label: 'Last login',      kind: 'date',    get: s => s.activeSession?.lastLoginTime,
    ops: [...DATE_OPS, { key: 'never', label: 'never (no login yet)' }, { key: 'ever', label: 'at least once' }] },
  { key: 'level',      label: 'Level',           kind: 'enum',
    options: CA_LEVELS.map(l => ({ key: l, label: l })), get: s => s.caLevel },
  { key: 'group',      label: 'Group',           kind: 'enum',
    options: [{ key: 'group1', label: 'Group 1' }, { key: 'group2', label: 'Group 2' }, { key: 'both', label: 'Both groups' }],
    get: s => s.caGroup },
  // The exam sitting ('Jan 2027'). Same name and choices as the Progress
  // list's Batch: the page fills in every sitting students actually have
  // (withSittingOptions), past ones marked; the upcoming list is only the
  // fallback before students load. Key stays 'attempt' for saved views.
  { key: 'attempt',    label: 'Batch (exam sitting)', kind: 'enum', dynamicOptions: true,
    options: ATTEMPT_OPTIONS,
    get: s => (typeof s.caAttempt === 'string' ? s.caAttempt.trim() : s.caAttempt) },
  // The month the current batch began ('YYYY-MM', sent by /api/admin/users
  // and the Progress list) — splits one sitting (every Foundation · May 2028
  // student) into intakes. Options filled in by withJoinedMonthOptions().
  // Every student has one, so no "is not set".
  { key: 'joinedMonth', label: 'Joined month (batch start)', kind: 'enum', dynamicOptions: true, options: [],
    ops: [{ key: 'is', label: 'is' }, { key: 'isnt', label: "isn't" }],
    get: s => s.joinedMonth },
  // What they came for. 'is' = holds any of the picked programs, "isn't" =
  // holds none of them; a student may have several.
  { key: 'program',    label: 'Program',         kind: 'program',
    ops: [
      { key: 'is',      label: 'is any of' },
      { key: 'isnt',    label: 'is none of' },
      { key: 'not_set', label: 'is not set' },
    ] },
  // Class status (Active / Inactive / Completed) and Student status (Top /
  // Follow-up / No follow-up) — only Class students carry them. Every student
  // reads as one chip: a status, 'not_set' (Class student, nothing picked yet)
  // or 'not_class' (everyone else), so "is Active" never picks up a
  // Workout-only student. "Not set" is a chip, not the "is not set" operator.
  ...[
    { key: 'classStatus',   label: 'Class status',   list: CLASS_STATUSES },
    { key: 'studentStatus', label: 'Student status', list: STUDENT_STATUSES },
  ].map(f => ({
    key: f.key, label: f.label, kind: 'enum', ops: ENUM_OPS.filter(o => o.key !== 'not_set'),
    options: [
      ...f.list.map(s => ({ key: s.key, label: s.label })),
      { key: 'not_set',   label: 'Not set' },
      { key: 'not_class', label: 'Not a Class student' },
    ],
    get: s => isClassStudent(s) ? (s[f.key] || 'not_set') : 'not_class',
  })),
  { key: 'enrolledFor', label: 'Enrolled for',   kind: 'enrolled',
    options: ENROLMENT_OPTIONS, ops: ENUM_OPS.filter(o => o.key !== 'not_set') },
  { key: 'subject',    label: 'Studies subject', kind: 'subject',
    ops: [
      { key: 'any',  label: 'includes any of' },
      { key: 'all',  label: 'includes all of' },
      { key: 'none', label: 'includes none of' },
    ] },
  { key: 'slot',       label: 'Slot availability', kind: 'slot',  ops: ENUM_OPS },
  { key: 'classDays',  label: 'Class days',      kind: 'enum',
    options: [{ key: 'weekdays', label: 'Weekdays only' }, { key: 'weekends', label: 'Weekends only' }, { key: 'both', label: 'All 7 days' }],
    get: classDaysOf },
  // One operator per rung of the per-student ladder the Progress pages show
  // (not allotted → allotted → attended → completed), plus the "at least"
  // supersets a scheduler actually asks for ("who still needs a class", "who
  // has sat one"). 'done' / 'not_done' are the original two, kept so saved
  // views keep working.
  { key: 'chapter',    label: 'Chapter status', kind: 'chapter',
    ops: [
      { key: 'not_done',      label: 'is not completed (any of the below)' },
      { key: 'not_allotted',  label: 'is not allotted — no class yet' },
      { key: 'allotted',      label: 'is allotted, not attended' },
      { key: 'attended',      label: 'is attended, not completed' },
      { key: 'done',          label: 'is completed' },
      { key: 'allotted_plus', label: 'has a class (allotted, attended or completed)' },
      { key: 'attended_plus', label: 'has attended (attended or completed)' },
    ] },
  // One paper's "topics done" % — the same number as the student's report
  // (server/utils/subjectProgressBatch.js). Shared with the Progress list.
  { key: 'subjectProgress', label: 'Subject progress (% topics done)', kind: 'subjectProgress',
    ops: [
      { key: 'below',       label: 'is below' },
      { key: 'at_least',    label: 'is at least' },
      { key: 'between',     label: 'is between' },
      { key: 'not_started', label: 'is 0% (nothing done)' },
      { key: 'completed',   label: 'is 100% (all done)' },
    ] },
  { key: 'source',     label: 'Source',          kind: 'enum',
    options: [{ key: 'shopify', label: 'Shopify' }, { key: 'website', label: 'Website' }, { key: 'combo', label: 'Combo' }, { key: 'custom', label: 'Added by admin' }],
    get: s => s.source },
]

// `defs` lets another page (the Progress list — lib/progressFilter.js) offer
// its own field list through the same row editor.
export const fieldDef = (key, defs = FIELD_DEFS) => defs.find(f => f.key === key) || null
export const opsFor = (def) => def.ops || (def.kind === 'text' ? TEXT_OPS : def.kind === 'enum' ? ENUM_OPS : [])

let nextId = 1
export function newCondition(fieldKey = 'name', defs = FIELD_DEFS) {
  const def = fieldDef(fieldKey, defs)
  const ops = opsFor(def)
  return {
    id: `c${Date.now()}_${nextId++}`,
    field: fieldKey,
    op: ops[0]?.key || 'is',
    value: def.kind === 'enum' || def.kind === 'subject' || def.kind === 'program' ? []
      : def.kind === 'enrolled' ? { keys: [], subjectIds: [] }
      : def.kind === 'slot' ? { slot: '', days: '' }
      : def.kind === 'chapter' ? { subjectId: '', chapterId: '', unitId: '' }
      : def.kind === 'subjectProgress' ? { subjectId: '', percent: '', min: '', max: '' }
      : def.kind === 'date' ? {}
      : '',
  }
}

// Saved views from before the multi-pick subject upgrade carry a single id and
// the old operator names — normalise so old views keep working unchanged.
const SUBJECT_OP_ALIAS = { studies: 'any', not_studies: 'none' }
export const subjectIdsOf = (c) =>
  Array.isArray(c.value) ? c.value : c.value ? [String(c.value)] : []
export function normalizeCondition(c, defs = FIELD_DEFS) {
  const kind = fieldDef(c.field, defs)?.kind
  if (kind === 'subject') return { ...c, op: SUBJECT_OP_ALIAS[c.op] || c.op, value: subjectIdsOf(c) }
  // Slot rows saved while availability was per paper carried a subjectId;
  // nothing is per paper any more, so they become "that slot, on any day".
  if (kind === 'slot') return { ...c, value: { slot: c.value?.slot || '', days: c.value?.days || '' } }
  // "Enrolled for" rows saved before the group split were a plain key list, and
  // 'group' meant any group — which is now all three group keys.
  if (kind === 'enrolled') {
    const raw = Array.isArray(c.value) ? { keys: c.value } : (c.value || {})
    const keys = (raw.keys || []).flatMap(k => k === 'group' ? ['group1', 'group2', 'both'] : [k])
    return { ...c, value: { keys: [...new Set(keys)], subjectIds: (raw.subjectIds || []).map(String) } }
  }
  return c
}

export const chapterConditionKey = (c) =>
  `${c.value?.subjectId || ''}|${c.value?.chapterId || ''}|${c.value?.unitId || ''}`

// A whole percent 0–100 as typed, else NaN.
export const percentValue = (v) => {
  const s = String(v ?? '').trim()
  return /^\d+$/.test(s) && Number(s) <= 100 ? Number(s) : NaN
}
// What's wrong with a Subject progress row's numbers as typed — null if
// nothing (blank boxes are "not filled in yet", not a problem).
export function subjectProgressProblem(c) {
  const v = c?.value || {}
  const bad = (x) => String(x ?? '').trim() !== '' && Number.isNaN(percentValue(x))
  if (c?.op === 'between') {
    if (bad(v.min) || bad(v.max)) return 'Enter whole percents from 0 to 100'
    if (!Number.isNaN(percentValue(v.min)) && !Number.isNaN(percentValue(v.max)) && percentValue(v.min) > percentValue(v.max)) return 'The first percent is above the second'
  } else if (['below', 'at_least'].includes(c?.op) && bad(v.percent)) {
    return 'Enter a whole percent from 0 to 100'
  }
  return null
}

// Has the admin filled the row in enough for it to act? Half-built rows are
// ignored rather than silently matching nobody.
export function conditionComplete(c, defs = FIELD_DEFS) {
  const def = fieldDef(c.field, defs)
  if (!def) return false
  switch (def.kind) {
    case 'text':
      return ['empty', 'not_empty'].includes(c.op) || !!String(c.value || '').trim()
    case 'date':
      if (['never', 'ever'].includes(c.op)) return true
      if (c.op === 'last') return Number(c.value?.days) > 0
      if (c.op === 'between') return !!c.value?.from && !!c.value?.to
      return !!c.value?.date
    case 'enum':
      return c.op === 'not_set' || (Array.isArray(c.value) && c.value.length > 0)
    case 'subject':
      return subjectIdsOf(c).length > 0
    case 'program':
      return c.op === 'not_set' || (Array.isArray(c.value) && c.value.length > 0)
    case 'enrolled':
      return (c.value?.keys || []).length > 0
    case 'slot':
      return c.op === 'not_set' ? true : !!c.value?.slot
    case 'chapter':
      return !!c.value?.subjectId && !!c.value?.chapterId
    // Progress list only (lib/progressFilter.js) — one paper's % topics done.
    case 'subjectProgress': {
      if (!c.value?.subjectId) return false
      if (['not_started', 'completed'].includes(c.op)) return true
      const filled = (v) => String(v ?? '').trim() !== ''
      const ready = c.op === 'between' ? filled(c.value.min) && filled(c.value.max) : filled(c.value.percent)
      return ready && !subjectProgressProblem(c)
    }
    default:
      return false
  }
}

// The fetched buckets for one chapter/unit: exclusive rungs, as the server
// sends them. Anyone in none of the three is not allotted.
export const isChapterBuckets = (b) =>
  !!b && b.done instanceof Set && b.attended instanceof Set && b.allotted instanceof Set

export function chapterStatusOf(student, buckets) {
  const id = String(student._id)
  return buckets.done.has(id) ? 'done'
    : buckets.attended.has(id) ? 'attended'
    : buckets.allotted.has(id) ? 'allotted'
    : 'not_allotted'
}

// Chapter rows also need their buckets fetched before they may filter.
export function conditionReady(c, ctx) {
  const kind = fieldDef(c.field)?.kind
  if (kind === 'subjectProgress') return ctx.subjectProgress?.[String(c.value?.subjectId || '').toLowerCase()] instanceof Map
  if (kind !== 'chapter') return true
  return isChapterBuckets(ctx.chapterSets?.[chapterConditionKey(c)])
}

const dayStart = (ymd) => {
  const [y, m, d] = String(ymd).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1).getTime()
}
const DAY_MS = 24 * 60 * 60 * 1000

function evalDate(raw, c) {
  if (c.op === 'never') return !raw
  if (c.op === 'ever') return !!raw
  if (!raw) return false
  const t = new Date(raw).getTime()
  switch (c.op) {
    case 'last':    return t >= Date.now() - Number(c.value.days) * DAY_MS
    case 'before':  return t < dayStart(c.value.date)
    case 'after':   return t >= dayStart(c.value.date)
    case 'between': return t >= dayStart(c.value.from) && t < dayStart(c.value.to) + DAY_MS
    default:        return true
  }
}

function evalText(raw, c) {
  const v = String(raw || '').toLowerCase()
  const q = String(c.value || '').trim().toLowerCase()
  switch (c.op) {
    case 'contains':     return v.includes(q)
    case 'not_contains': return !v.includes(q)
    case 'is':           return v === q
    case 'isnt':         return v !== q
    case 'starts':       return v.startsWith(q)
    case 'empty':        return !v
    case 'not_empty':    return !!v
    default:             return true
  }
}

// ctx: { subjectsById: Map(id → subject doc),
//        chapterSets: { key → { done, attended, allotted: Set(userId) } | 'error' } }
// Incomplete rows pass everyone (see conditionComplete); not-ready chapter rows
// are the caller's job to surface — here they also pass everyone.
export function evalCondition(student, c, ctx) {
  if (!conditionComplete(c)) return true
  const def = fieldDef(c.field)
  switch (def.kind) {
    case 'text': return evalText(def.get(student), c)
    case 'date': return evalDate(def.get(student), c)
    case 'enum': {
      const raw = def.get(student) || null
      if (c.op === 'not_set') return !raw
      const inList = c.value.includes(raw)
      return c.op === 'is' ? inList : !inList
    }
    case 'subject': {
      const op = SUBJECT_OP_ALIAS[c.op] || c.op
      const docs = subjectIdsOf(c).map(id => ctx.subjectsById?.get(String(id))).filter(Boolean)
      if (!docs.length) return true   // every picked subject was deleted since the view was saved
      const hits = docs.filter(sub => studiesSubject(student, sub)).length
      return op === 'any' ? hits > 0
        : op === 'all' ? hits === docs.length
        : hits === 0
    }
    case 'program': {
      const mine = new Set(student.programs || [])
      if (c.op === 'not_set') return mine.size === 0
      const hit = c.value.some(k => mine.has(k))
      return c.op === 'is' ? hit : !hit
    }
    case 'enrolled': {
      const mine = enrolmentOf(student)
      let hit = c.value.keys.includes(mine)
      // Papers ticked under "Specific subjects" narrow it to students enrolled
      // for any of them. Papers deleted since (or not loaded yet) are skipped;
      // with none left, every specific-subjects student matches.
      const picked = (c.value.subjectIds || []).filter(id => ctx.subjectsById?.has(String(id)))
      if (hit && mine === 'subjects' && picked.length) {
        const own = new Set(student.caSubjects.map(String))
        hit = picked.some(id => own.has(String(id)))
      }
      return c.op === 'is' ? hit : !hit
    }
    case 'slot': {
      // days '' = either day type counts; otherwise only the picked one.
      const types = c.value?.days ? [c.value.days] : DAY_TYPES.map(d => d.key)
      if (c.op === 'not_set') return types.every(t => !availableSlots(student, t).length)
      const match = types.some(t => availableSlots(student, t).includes(c.value.slot))
      return c.op === 'is' ? match : !match
    }
    case 'subjectProgress': {
      const map = ctx.subjectProgress?.[String(c.value.subjectId).toLowerCase()]
      if (!(map instanceof Map)) return true   // still loading / errored — don't hide anyone
      const p = map.get(String(student._id))
      if (!p) return false                     // paper not on this student's report
      switch (c.op) {
        case 'below':       return p.percent < percentValue(c.value.percent)
        case 'at_least':    return p.percent >= percentValue(c.value.percent)
        case 'between':     return p.percent >= percentValue(c.value.min) && p.percent <= percentValue(c.value.max)
        case 'not_started': return p.done === 0
        case 'completed':   return p.total > 0 && p.done === p.total
        default:            return true
      }
    }
    case 'chapter': {
      const buckets = ctx.chapterSets?.[chapterConditionKey(c)]
      if (!isChapterBuckets(buckets)) return true   // still loading / errored — don't hide anyone
      const st = chapterStatusOf(student, buckets)
      switch (c.op) {
        case 'done':          return st === 'done'
        case 'not_done':      return st !== 'done'
        case 'attended':      return st === 'attended'
        case 'allotted':      return st === 'allotted'
        case 'not_allotted':  return st === 'not_allotted'
        case 'attended_plus': return st === 'attended' || st === 'done'
        case 'allotted_plus': return st !== 'not_allotted'
        default:              return true
      }
    }
    default: return true
  }
}

// ─────────────────────────── exam sittings (Batch) ───────────────────────────

// Has this sitting's exam month already ended? 'Sep 2026' → true from Oct 2026.
export function sittingOver(label, now = new Date()) {
  const t = Date.parse(`1 ${label}`)
  if (!Number.isFinite(t)) return false
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth() + 1, 1) <= now
}

// `fields` with the Batch field `key` offering every sitting in `sittings`
// plus any a row already holds (a saved view's sitting nobody has any more
// stays visible and removable), in calendar order, past ones marked
// "exam over". Used by the scheduler ('attempt') and Progress list ('batch').
export function withSittingOptions(fields, key, sittings, conditions = []) {
  const held = conditions.filter(c => c.field === key && Array.isArray(c.value)).flatMap(c => c.value)
  const list = [...new Set([...(sittings || []), ...held].filter(b => typeof b === 'string' && b.trim()).map(b => b.trim()))]
  const time = (b) => { const t = Date.parse(`1 ${b}`); return Number.isFinite(t) ? t : Infinity }
  list.sort((a, b) => time(a) - time(b) || a.localeCompare(b))
  const options = list.map(b => ({ key: b, label: sittingOver(b) ? `${b} · exam over` : b }))
  return fields.map(f => (f.key === key ? { ...f, options } : f))
}

// `fields` with the Joined month choices: every month the students have plus
// any a saved row still holds, oldest first ('2026-10' → 'Oct 2026').
export function withJoinedMonthOptions(fields, months, conditions = []) {
  const held = conditions.filter(c => c.field === 'joinedMonth' && Array.isArray(c.value)).flatMap(c => c.value)
  const list = [...new Set([...(months || []), ...held].filter(m => typeof m === 'string' && m))].sort()
  const options = list.map(m => ({ key: m, label: joinedMonthLabel(m).replace(/^Joined /, '') }))
  return fields.map(f => (f.key === 'joinedMonth' ? { ...f, options } : f))
}

// ─────────────────────────── AND / OR between rows ───────────────────────────
// Every row after the first carries join: 'and' | 'or' — how it joins the row
// above (rows without one, e.g. views saved before joins existed, read as
// AND). AND binds tighter than OR: "1 AND 2 OR 3" = (1 AND 2) OR 3, so the
// rows fall into AND-groups split at every OR, and a student passes when any
// group holds whole. Used by the scheduler roster and the Progress list (whose
// server, utils/progressFilter.js, applies the same rule).

export const JOINS = { and: 'AND', or: 'OR' }

// Rows → AND-groups, split at every OR. Each entry keeps the row's index so
// the panel can number rows "1, 2, 3" the same way inside and across groups.
export function groupConditions(conditions) {
  const groups = []
  conditions.forEach((c, i) => {
    if (!groups.length || c.join === 'or') groups.push([])
    groups[groups.length - 1].push({ c, i })
  })
  return groups
}

// "(1 AND 2) OR 3" — the plain reading of the rows, for the panel and button.
// `only` = the rows that count (filled in); others are left out.
export function describeFilter(conditions, only = () => true) {
  const groups = groupConditions(conditions)
    .map(g => g.filter(x => only(x.c)).map(x => String(x.i + 1)))
    .filter(g => g.length)
  if (!groups.length) return ''
  return groups.map(g => (g.length > 1 && groups.length > 1 ? `(${g.join(' AND ')})` : g.join(' AND '))).join(' OR ')
}

// Removing a row that starts a box must not merge the next row into the box
// above — the next row inherits the OR.
export function removeConditionAt(conditions, id) {
  const i = conditions.findIndex(c => c.id === id)
  if (i < 0) return conditions
  const next = conditions.slice()
  if (next[i].join === 'or' && next[i + 1]?.join === 'and') next[i + 1] = { ...next[i + 1], join: 'or' }
  next.splice(i, 1)
  return next
}

// Does this student pass the whole filter? Half-built rows, and rows the
// caller says to ignore (their data failed to load), drop out of their group
// first — so under OR they can't make everyone match — and a group left empty
// drops out whole. No rows left = no filter.
export function matchesConditions(student, conditions, ctx, isIgnored = () => false) {
  const groups = groupConditions(conditions)
    .map(g => g.map(x => x.c).filter(c => conditionComplete(c) && !isIgnored(c)))
    .filter(g => g.length)
  if (!groups.length) return true
  return groups.some(g => g.every(c => evalCondition(student, c, ctx)))
}
