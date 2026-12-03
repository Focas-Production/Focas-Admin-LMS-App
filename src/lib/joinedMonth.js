// "Joined" filter: the month a student's current batch began, sent by the
// server as "YYYY-MM" (India time). Splits one sitting (every Foundation ·
// May 2028 student) into intakes.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// "2026-10" → "Joined Oct 2026".
export function joinedMonthLabel(value) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(value || ''))
  return m ? `Joined ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(value || '')
}
