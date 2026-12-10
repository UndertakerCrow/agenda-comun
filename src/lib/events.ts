import type { CommunityEvent, NewEventInput } from '../types'
import { isSupabaseConfigured, supabase } from './supabase'
import { AppError, assertEventInput } from './validate'

const STORAGE_KEY = 'agenda-comun-events-v1'
const REGISTRATION_KEY = 'agenda-comun-registrations-v1'
const DEVICE_KEY = 'agenda-comun-device'

export function getLocalOrganizerId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY)
    if (existing) return existing
    const created = `device-${crypto.randomUUID()}`
    localStorage.setItem(DEVICE_KEY, created)
    return created
  } catch {
    return 'device-local'
  }
}
const accentCycle: CommunityEvent['accent'][] = ['mint', 'lavender', 'amber', 'blue']

function at(dayOffset: number, hour: number, minute = 0) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date())
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return new Date(Date.UTC(read('year'), read('month') - 1, read('day') + dayOffset, hour + 5, minute)).toISOString()
}

export const demoEvents: CommunityEvent[] = [
  { id: 'demo-1', title: 'Café de ideas: crear juntos', description: 'Un encuentro abierto para compartir proyectos, conectar con otros creadores y encontrar nuevas colaboraciones.', category: 'Comunidad', mode: 'Presencial', startsAt: at(1, 9, 30), endsAt: at(1, 11), organizer: 'Casa Común', organizerId: null, location: 'Casa Taller, Chapinero', meetingUrl: null, hasMeetingLink: false, capacity: 30, attendeeCount: 18, status: 'published', accent: 'mint' },
  { id: 'demo-2', title: 'Diseño de servicios digitales', description: 'Taller práctico para convertir una idea en un servicio útil: mapa de experiencia, prototipo y siguiente paso.', category: 'Taller', mode: 'Virtual', startsAt: at(2, 16), endsAt: at(2, 17, 30), organizer: 'Laboratorio Abierto', organizerId: null, location: null, meetingUrl: 'https://meet.example.com/diseno-servicios', hasMeetingLink: true, capacity: 60, attendeeCount: 42, status: 'published', accent: 'lavender' },
  { id: 'demo-3', title: 'Mesa de trabajo: agenda cultural', description: 'Planeemos las actividades del próximo mes con colectivos, espacios y personas de la comunidad.', category: 'Reunión', mode: 'Híbrido', startsAt: at(4, 10), endsAt: at(4, 11, 30), organizer: 'Red Cultural Bogotá', organizerId: null, location: 'Biblioteca del Parque', meetingUrl: 'https://meet.example.com/agenda-cultural', hasMeetingLink: true, capacity: 24, attendeeCount: 12, status: 'published', accent: 'amber' },
  { id: 'demo-4', title: 'Noche de cine y conversación', description: 'Una función comunitaria para descubrir cine independiente y conversar sin afán al terminar.', category: 'Cultura', mode: 'Presencial', startsAt: at(6, 18, 30), endsAt: at(6, 20, 30), organizer: 'Cine al Parque', organizerId: null, location: 'Auditorio La Esquina', meetingUrl: null, hasMeetingLink: false, capacity: 80, attendeeCount: 80, status: 'published', accent: 'blue' },
  { id: 'demo-5', title: 'Introducción a Supabase', description: 'Sesión colaborativa para dar los primeros pasos con una base de datos y políticas de acceso seguras.', category: 'Aprendizaje', mode: 'Virtual', startsAt: at(8, 14), endsAt: at(8, 15, 30), organizer: 'Código en Común', organizerId: null, location: null, meetingUrl: 'https://meet.example.com/intro-supabase', hasMeetingLink: true, capacity: 45, attendeeCount: 29, status: 'published', accent: 'mint' },
  { id: 'demo-6', title: 'Encuentro de huertas urbanas', description: 'Intercambio de semillas, ideas y aprendizajes para activar nuevas huertas en el barrio.', category: 'Comunidad', mode: 'Presencial', startsAt: at(11, 8), endsAt: at(11, 11), organizer: 'Semilla Urbana', organizerId: null, location: 'Parque de los Hippies', meetingUrl: null, hasMeetingLink: false, capacity: null, attendeeCount: 31, status: 'published', accent: 'lavender' },
]

function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    throw new AppError('Este navegador no pudo guardar el cambio. Libera espacio o sal del modo privado.')
  }
}

function normalize(row: Partial<CommunityEvent> & { meeting_url?: string | null; has_meeting_link?: boolean; starts_at?: string; ends_at?: string; organizer_id?: string | null; attendee_count?: number }): CommunityEvent {
  const meetingUrl = row.meetingUrl ?? row.meeting_url ?? null
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    category: (row.category ?? 'Comunidad') as CommunityEvent['category'],
    mode: (row.mode ?? 'Presencial') as CommunityEvent['mode'],
    startsAt: row.startsAt ?? row.starts_at ?? new Date().toISOString(),
    endsAt: row.endsAt ?? row.ends_at ?? new Date().toISOString(),
    organizer: String(row.organizer ?? 'Comunidad'),
    organizerId: row.organizerId ?? row.organizer_id ?? null,
    location: row.location ?? null,
    meetingUrl,
    hasMeetingLink: Boolean(row.hasMeetingLink ?? row.has_meeting_link ?? meetingUrl),
    capacity: row.capacity ?? null,
    attendeeCount: row.attendeeCount ?? row.attendee_count ?? 0,
    status: row.status === 'cancelled' ? 'cancelled' : 'published',
    accent: row.accent ?? 'mint',
  }
}

function readLocalEvents(): CommunityEvent[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return demoEvents.map((event) => ({ ...event }))
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed)) return demoEvents.map((event) => ({ ...event }))
    return parsed.map((row) => normalize(row as CommunityEvent))
  } catch {
    return demoEvents.map((event) => ({ ...event }))
  }
}

export function getLocalRegistrations(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(REGISTRATION_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export async function getEvents(): Promise<CommunityEvent[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('community_events_feed').select('*').order('starts_at')
    if (error) throw error
    return (data ?? []).map((row) => normalize(row as CommunityEvent))
  }
  return readLocalEvents()
}

export async function getMyRegistrations(userId: string): Promise<string[]> {
  if (!isSupabaseConfigured || !supabase) return getLocalRegistrations()
  const { data, error } = await supabase.from('event_registrations').select('event_id').eq('user_id', userId)
  if (error) throw error
  return (data ?? []).map((row) => String((row as { event_id: string }).event_id))
}

export async function attachMeetingLinks(events: CommunityEvent[]): Promise<CommunityEvent[]> {
  if (!isSupabaseConfigured || !supabase) return events
  const { data, error } = await supabase.rpc('my_meeting_links')
  if (error || !data) return events
  const links = new Map((data as Array<{ event_id: string; meeting_url: string | null }>).map((row) => [row.event_id, row.meeting_url]))
  return events.map((event) => (links.has(event.id) ? { ...event, meetingUrl: links.get(event.id) ?? null } : event))
}

export async function createEvent(input: NewEventInput, organizerId?: string): Promise<CommunityEvent> {
  assertEventInput(input)
  const accent = accentCycle[Math.floor(Math.random() * accentCycle.length)]
  if (isSupabaseConfigured && supabase) {
    if (!organizerId) throw new AppError('Inicia sesión para publicar un evento en la agenda compartida.')
    const { data, error } = await supabase.from('community_events').insert({
      title: input.title.trim(),
      description: input.description.trim(),
      category: input.category,
      mode: input.mode,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      organizer: input.organizer.trim(),
      organizer_id: organizerId,
      location: input.location,
      meeting_url: input.meetingUrl,
      capacity: input.capacity,
      status: 'published',
      accent,
    }).select('id, title, description, category, mode, starts_at, ends_at, organizer, organizer_id, location, capacity, status, accent').single()
    if (error) throw error
    const created = normalize(data as unknown as CommunityEvent)
    return { ...created, meetingUrl: input.meetingUrl, hasMeetingLink: Boolean(input.meetingUrl) }
  }

  const event: CommunityEvent = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim(),
    organizer: input.organizer.trim(),
    id: `local-${crypto.randomUUID()}`,
    organizerId: getLocalOrganizerId(),
    hasMeetingLink: Boolean(input.meetingUrl),
    attendeeCount: 0,
    status: 'published',
    accent,
  }
  const events = readLocalEvents()
  persist(STORAGE_KEY, JSON.stringify([...events, event]))
  return event
}

export async function registerForEvent(eventId: string, userId?: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    if (!userId) throw new AppError('Inicia sesión para confirmar tu asistencia.')
    const { error } = await supabase.from('event_registrations').insert({ event_id: eventId, user_id: userId })
    if (error && error.code !== '23505') throw error
    return
  }

  const events = readLocalEvents()
  const event = events.find((item) => item.id === eventId && item.status === 'published')
  if (!event) throw new AppError('Ese evento ya no está disponible.')
  if (new Date(event.endsAt).getTime() < Date.now()) throw new AppError('Este evento ya terminó.')
  const ids = getLocalRegistrations()
  if (ids.includes(eventId)) return
  if (event.capacity != null && event.attendeeCount >= event.capacity) throw new AppError('El cupo de este evento ya está completo.')
  event.attendeeCount += 1
  persist(STORAGE_KEY, JSON.stringify(events))
  persist(REGISTRATION_KEY, JSON.stringify([...ids, eventId]))
}

export async function cancelRegistration(eventId: string, userId?: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    if (!userId) throw new AppError('Inicia sesión para cambiar tu asistencia.')
    const { error } = await supabase.from('event_registrations').delete().eq('event_id', eventId).eq('user_id', userId)
    if (error) throw error
    return
  }

  const ids = getLocalRegistrations()
  if (!ids.includes(eventId)) return
  const events = readLocalEvents()
  const event = events.find((item) => item.id === eventId)
  if (event) event.attendeeCount = Math.max(0, event.attendeeCount - 1)
  persist(STORAGE_KEY, JSON.stringify(events))
  persist(REGISTRATION_KEY, JSON.stringify(ids.filter((id) => id !== eventId)))
}
