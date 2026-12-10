export type CalendarEvent = {
  id: string
  title: string
  description: string
  startsAt: string
  endsAt: string
  location: string | null
  meetingUrl: string | null
  includeMeetingLink: boolean
  now?: Date
}

export function buildIcs(event: CalendarEvent): string {
  const place = event.location ?? (event.includeMeetingLink && event.meetingUrl ? event.meetingUrl : 'En línea, enlace tras inscribirte')
  const description = event.includeMeetingLink && event.meetingUrl ? `${event.description}\n${event.meetingUrl}` : event.description
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Agenda Comun//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${safeToken(event.id)}@agenda-comun`,
    `DTSTAMP:${stamp(event.now ?? new Date())}`,
    `DTSTART:${stamp(new Date(event.startsAt))}`,
    `DTEND:${stamp(new Date(event.endsAt))}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    `LOCATION:${escapeIcs(place)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(foldLine).join('\r\n')}\r\n`
}

export function icsFileName(title: string): string {
  const slug = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${slug || 'evento'}.ics`
}

function stamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|\n|\r/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
}

function safeToken(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_-]/g, '')
  return cleaned || 'evento'
}

function foldLine(line: string): string {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line
  const parts: string[] = []
  let chunk = ''
  let size = 0
  let first = true
  for (const char of line) {
    const charSize = encoder.encode(char).length
    const max = first ? 75 : 74
    if (chunk && size + charSize > max) {
      parts.push(chunk)
      chunk = char
      size = charSize
      first = false
    } else {
      chunk += char
      size += charSize
    }
  }
  if (chunk) parts.push(chunk)
  return parts.map((part, index) => (index === 0 ? part : ` ${part}`)).join('\r\n')
}
