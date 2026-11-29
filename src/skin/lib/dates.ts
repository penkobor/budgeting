/** Local-day helpers and Russian wording shared by the skin app's pure logic. */
import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns'

export type ISODate = string // 'yyyy-MM-dd' in the user's local time zone

export const toISO = (d: Date): ISODate => format(d, 'yyyy-MM-dd')
export const todayISO = (now: Date = new Date()): ISODate => toISO(now)
export const daysBetween = (from: ISODate, to: ISODate): number =>
  differenceInCalendarDays(parseISO(to), parseISO(from))
export const shiftISO = (d: ISODate, days: number): ISODate => toISO(addDays(parseISO(d), days))
export const weekStartISO = (d: ISODate): ISODate => toISO(startOfWeek(parseISO(d), { weekStartsOn: 1 }))
/** ISO weekday: 1 = Monday … 7 = Sunday. */
export const isoWeekday = (d: ISODate): number => {
  const w = parseISO(d).getDay()
  return w === 0 ? 7 : w
}
/** Local calendar day of a timestamptz string. */
export const dayOf = (timestamp: string): ISODate => toISO(new Date(timestamp))

/** Russian plural: pluralRu(5, ['день', 'дня', 'дней']) → 'дней'. */
export function pluralRu(n: number, forms: readonly [string, string, string]): string {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return forms[2]
  if (b > 1 && b < 5) return forms[1]
  if (b === 1) return forms[0]
  return forms[2]
}

export const DAY_FORMS = ['день', 'дня', 'дней'] as const

export function relativeDaysRu(daysAgo: number): string {
  if (daysAgo <= 0) return 'сегодня'
  if (daysAgo === 1) return 'вчера'
  if (daysAgo === 2) return 'позавчера'
  return `${daysAgo} ${pluralRu(daysAgo, DAY_FORMS)} назад`
}

export const fmtNum = (v: number): string => v.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
