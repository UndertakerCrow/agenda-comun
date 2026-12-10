const ZONE = 'America/Bogota'

export function bogotaDateTimeToIso(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return ''
  const [, year, month, day, hour, minute] = match
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour) + 5, Number(minute))).toISOString()
}

export function bogotaDateTimeInput(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`
}

export function bogotaKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export function bogotaParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date)
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { year: read('year'), month: read('month'), day: read('day') }
}

export function bogotaDate(year: number, month: number, day: number): Date {
  const index = year * 12 + (month - 1)
  const nextYear = Math.floor(index / 12)
  const nextMonth = index - nextYear * 12
  return new Date(Date.UTC(nextYear, nextMonth, day, 17, 0, 0))
}

export function addBogotaMonths(date: Date, delta: number): Date {
  const parts = bogotaParts(date)
  return bogotaDate(parts.year, parts.month + delta, 1)
}

export function bogotaMonthGrid(anchor: Date): Date[] {
  const parts = bogotaParts(anchor)
  const first = bogotaDate(parts.year, parts.month, 1)
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, weekday: 'short' }).format(first)
  const offsets: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
  const start = bogotaDate(parts.year, parts.month, 1 - (offsets[weekday] ?? 0))
  return Array.from({ length: 42 }, (_, index) => {
    const cursor = new Date(start.getTime() + index * 24 * 60 * 60 * 1000)
    const day = bogotaParts(cursor)
    return bogotaDate(day.year, day.month, day.day)
  })
}
