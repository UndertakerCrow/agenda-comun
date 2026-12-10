import type { EventMode, NewEventInput } from '../types'

export class AppError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AppError'
  }
}

export type EventDraft = {
  title: string
  description: string
  organizer: string
  start: string
  end: string
  mode: EventMode
  location: string
  meetingUrl: string
  capacity: string
}

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/
const ORGANIZER_NAME = /^(?=.*\p{L})[\p{L}\p{M}0-9 .&'’-]{2,60}$/u
const FAVORITE_ID = /^[A-Za-z0-9_-]{1,80}$/
const MAX_FAVORITES = 100
const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000
const MAX_HORIZON_MS = 18 * 30 * 24 * 60 * 60 * 1000

export function validateEventDraft(draft: EventDraft): Record<string, string> {
  const errors: Record<string, string> = {}
  const title = draft.title.trim()
  const description = draft.description.trim()
  const organizer = draft.organizer.trim()

  if (title.length < 3 || title.length > 90) errors.title = 'Escribe un nombre entre 3 y 90 caracteres.'
  else if (CONTROL_CHARS.test(title) || /^https?:\/\//i.test(title) || !/[\p{L}\p{N}]/u.test(title)) {
    errors.title = 'El nombre necesita letras o números, sin ser solo un enlace.'
  }

  if (description.length < 10 || description.length > 500) errors.description = 'La descripción debe tener entre 10 y 500 caracteres.'
  else if (CONTROL_CHARS.test(description)) errors.description = 'La descripción contiene caracteres no válidos.'

  if (!ORGANIZER_NAME.test(organizer) || !/\p{L}/u.test(organizer)) {
    errors.organizer = 'El organizador debe ser un nombre real: letras, espacios y signos como . & -.'
  }

  const start = parseLocalDateTime(draft.start)
  const end = parseLocalDateTime(draft.end)
  if (!start) errors.start = 'Elige una fecha y hora de inicio válidas.'
  else if (start.getTime() <= Date.now()) errors.start = 'El inicio tiene que ser posterior a este momento.'
  else if (start.getTime() > Date.now() + MAX_HORIZON_MS) errors.start = 'La fecha de inicio queda demasiado lejos. Usa un plazo de hasta 18 meses.'

  if (!end) errors.end = 'Elige una fecha y hora de cierre válidas.'
  else if (start && end.getTime() <= start.getTime()) errors.end = 'El cierre tiene que ser posterior al inicio.'
  else if (start && end.getTime() - start.getTime() > MAX_DURATION_MS) errors.end = 'Un evento de la agenda no puede durar más de 7 días. Revisa las fechas.'

  if (draft.mode === 'Presencial' || draft.mode === 'Híbrido') {
    if (draft.location.trim().length < 3 || draft.location.trim().length > 120 || CONTROL_CHARS.test(draft.location)) {
      errors.location = 'Añade un lugar reconocible, de 3 a 120 caracteres.'
    }
  }

  if (draft.mode === 'Virtual' || draft.mode === 'Híbrido') {
    const linkError = meetingLinkError(draft.meetingUrl)
    if (linkError) errors.meetingUrl = linkError
  }

  if (draft.capacity.trim()) {
    if (!/^\d+$/.test(draft.capacity.trim())) errors.capacity = 'El cupo debe ser un número entero, sin decimales ni signos.'
    else {
      const capacity = Number(draft.capacity)
      if (capacity < 1 || capacity > 100000) errors.capacity = 'Usa un cupo entre 1 y 100.000, o déjalo vacío si no hay límite.'
    }
  }

  return errors
}

export function assertEventInput(input: NewEventInput): void {
  const start = new Date(input.startsAt)
  const end = new Date(input.endsAt)
  const draft: EventDraft = {
    title: input.title,
    description: input.description,
    organizer: input.organizer,
    start: toLocalInput(start),
    end: toLocalInput(end),
    mode: input.mode,
    location: input.location ?? '',
    meetingUrl: input.meetingUrl ?? '',
    capacity: input.capacity == null ? '' : String(input.capacity),
  }
  const errors = validateEventDraft(draft)
  const first = Object.values(errors)[0]
  if (first) throw new AppError(first)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new AppError('Las fechas del evento no son válidas.')
}

export function meetingLinkError(value: string): string | null {
  const raw = value.trim()
  if (!raw) return 'Añade el enlace de la reunión.'
  if (/\s/.test(raw)) return 'El enlace no puede contener espacios.'
  if (raw.length > 300) return 'El enlace supera los 300 caracteres.'
  if (/^(javascript|data|file|blob):/i.test(raw)) return 'Ese tipo de enlace no es una reunión válida.'

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return 'Ese enlace no tiene un formato válido.'
  }

  if (url.protocol !== 'https:') return 'Usa un enlace seguro que empiece por https://.'
  if (url.username || url.password) return 'Quita el usuario y la contraseña del enlace.'

  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) return 'El dominio del enlace no es válido.'
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return 'El enlace debe apuntar a un sitio público.'
  if (isPrivateHost(host)) return 'El enlace no puede apuntar a una red privada.'
  if (!/^[a-z0-9.-]+$/.test(host)) return 'El dominio del enlace contiene caracteres no válidos.'

  const hasRoom = url.pathname.length > 1 || url.search.length > 1 || url.hash.length > 1
  if (!hasRoom) return 'Incluye la sala o el código de la reunión, no solo la página de inicio.'
  return null
}

export function readFavoriteIds(raw: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(parsed)) return []
    const unique: string[] = []
    for (const item of parsed) {
      if (typeof item !== 'string' || !FAVORITE_ID.test(item) || unique.includes(item)) continue
      unique.push(item)
      if (unique.length >= MAX_FAVORITES) break
    }
    return unique
  } catch {
    return []
  }
}

export function nextFavoriteIds(current: string[], eventId: string, exists: boolean): { ids: string[]; message: string; error?: string } {
  if (!FAVORITE_ID.test(eventId) || !exists) {
    return { ids: current, message: '', error: 'No encontramos ese evento para guardarlo.' }
  }
  if (current.includes(eventId)) {
    return { ids: current.filter((id) => id !== eventId), message: 'Quitado de tus favoritos.' }
  }
  if (current.length >= MAX_FAVORITES) {
    return { ids: current, message: '', error: 'Puedes guardar hasta 100 eventos. Quita uno para añadir otro.' }
  }
  return { ids: [...current, eventId], message: 'Guardado en tus favoritos.' }
}

export function toUserMessage(error: unknown, fallback: string): string {
  if (error instanceof AppError) return error.message
  const raw = error instanceof Error ? error.message : ''
  if (/cupo/i.test(raw)) return 'El cupo de este evento ya está completo.'
  if (/duplicate key|23505/i.test(raw)) return 'Ya estabas inscrito en este evento.'
  if (/JWT|session missing|Auth session/i.test(raw)) return 'Tu sesión expiró. Vuelve a ingresar.'
  if (/Failed to fetch|NetworkError|network/i.test(raw)) return 'Sin conexión con Supabase. Revisa tu red e inténtalo de nuevo.'
  if (/relation|does not exist|schema cache/i.test(raw)) return 'Falta crear las tablas. Ejecuta la migración SQL en el editor de Supabase.'
  if (/row-level security|42501|permission denied/i.test(raw)) return 'No tienes permiso para esta acción.'
  return fallback
}

function parseLocalDateTime(value: string): Date | null {
  const match = LOCAL_DATE.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59) return null
  const date = new Date(Date.UTC(year, month - 1, day, hour + 5, minute, 0, 0))
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date)
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  if (read('year') !== year || read('month') !== month || read('day') !== day || read('hour') !== hour || read('minute') !== minute) return null
  return date
}

function toLocalInput(date: Date): string {
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`
}

function isPrivateHost(host: string): boolean {
  if (host === '0.0.0.0' || host === '::1' || host.endsWith('.internal')) return true
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!ipv4) return false
  const octets = ipv4.slice(1).map(Number)
  if (octets.some((octet) => octet > 255)) return true
  const [a, b] = octets
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}
