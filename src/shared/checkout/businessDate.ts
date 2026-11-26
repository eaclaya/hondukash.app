/**
 * The tenant's calendar. A sale is dated by the tenant's day, as the web dates it: the device's UTC
 * date runs a day ahead from 18:00 in Tegucigalpa, which made `issue_date` tomorrow while the due
 * date counted from today, so a 30-day term reached the push as 29 and was refused.
 */

/** `YYYY-MM-DD` for `now` on the calendar of `timeZone`, else on the device's own calendar. */
export function businessDate(now: Date = new Date(), timeZone?: string | null): string {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now)
    } catch {
      // Unknown zone: fall through to the device's calendar, which is right for a device in it.
    }
  }
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** `date` (`YYYY-MM-DD`) plus `days` calendar days, free of time zones and daylight saving. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const shifted = new Date(Date.UTC(y, m - 1, d + days))
  return shifted.toISOString().slice(0, 10)
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}
