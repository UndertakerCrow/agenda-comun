import { isSupabaseConfigured, supabase } from './supabase'
import type { CommunityEvent, NewEventInput } from '../types'

const STORAGE_KEY = 'agenda-comun-events-v1'
const accentCycle: CommunityEvent['accent'][] = ['mint', 'lavender', 'amber', 'blue']

function at(dayOffset: number, hour: number, minute = 0) {
  const date = new Date()
  date.setDate(date.getDate() + dayOffset)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

export const demoEvents: CommunityEvent[] = [
  { id: 'demo-1', title: 'Café de ideas: crear juntos', description: 'Un encuentro abierto para compartir proyectos, conectar con otros creadores y encontrar nuevas colaboraciones.', category: 'Comunidad', mode: 'Presencial', startsAt: at(1, 9, 30), endsAt: at(1, 11), organizer: 'Casa Común', location: 'Casa Taller · Chapinero', meetingUrl: null, capacity: 30, attendeeCount: 18, status: 'published', accent: 'mint' },
  { id: 'demo-2', title: 'Diseño de servicios digitales', description: 'Taller práctico para convertir una idea en un servicio útil: mapa de experiencia, prototipo y siguiente paso.', category: 'Taller', mode: 'Virtual', startsAt: at(2, 16), endsAt: at(2, 17, 30), organizer: 'Laboratorio Abierto', location: null, meetingUrl: 'https://meet.google.com/', capacity: 60, attendeeCount: 42, status: 'published', accent: 'lavender' },
  { id: 'demo-3', title: 'Mesa de trabajo: agenda cultural', description: 'Planeemos las actividades del próximo mes con colectivos, espacios y personas de la comunidad.', category: 'Reunión', mode: 'Híbrido', startsAt: at(4, 10), endsAt: at(4, 11, 30), organizer: 'Red Cultural Bogotá', location: 'Biblioteca del Parque', meetingUrl: 'https://meet.google.com/', capacity: 24, attendeeCount: 12, status: 'published', accent: 'amber' },
  { id: 'demo-4', title: 'Noche de cine y conversación', description: 'Una función comunitaria para descubrir cine independiente y conversar sin afán al terminar.', category: 'Cultura', mode: 'Presencial', startsAt: at(6, 18, 30), endsAt: at(6, 20, 30), organizer: 'Cine al Parque', location: 'Auditorio La Esquina', meetingUrl: null, capacity: 80, attendeeCount: 53, status: 'published', accent: 'blue' },
  { id: 'demo-5', title: 'Introducción a Supabase', description: 'Sesión colaborativa para dar los primeros pasos con una base de datos y políticas de acceso seguras.', category: 'Aprendizaje', mode: 'Virtual', startsAt: at(8, 14), endsAt: at(8, 15, 30), organizer: 'Código en Común', location: null, meetingUrl: 'https://meet.google.com/', capacity: 45, attendeeCount: 29, status: 'published', accent: 'mint' },
  { id: 'demo-6', title: 'Encuentro de huertas urbanas', description: 'Intercambio de semillas, ideas y aprendizajes para activar nuevas huertas en el barrio.', category: 'Comunidad', mode: 'Presencial', startsAt: at(11, 8), endsAt: at(11, 11), organizer: 'Semilla Urbana', location: 'Parque de los Hippies', meetingUrl: null, capacity: null, attendeeCount: 31, status: 'published', accent: 'lavender' },
]

function mapRow(row: Record<string, any>): CommunityEvent {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    mode: row.mode,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    organizer: row.organizer,
    location: row.location,
    meetingUrl: row.meeting_url,
    capacity: row.capacity,
    attendeeCount: row.attendee_count ?? 0,
    status: row.status,
    accent: row.accent ?? 'mint',
  }
}

export async function getEvents(): Promise<CommunityEvent[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('community_events').select('*').order('starts_at')
    if (error) throw error
    return (data ?? []).map((row) => mapRow(row as Record<string, any>))
  }
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored ? JSON.parse(stored) as CommunityEvent[] : demoEvents
  } catch {
    return demoEvents
  }
}

export async function createEvent(input: NewEventInput, organizerId?: string): Promise<CommunityEvent> {
  const accent = accentCycle[Math.floor(Math.random() * accentCycle.length)]
  if (isSupabaseConfigured && supabase) {
    if (!organizerId) throw new Error('Inicia sesión para publicar un evento en la agenda compartida.')
    const { data, error } = await supabase.from('community_events').insert({
      title: input.title,
      description: input.description,
      category: input.category,
      mode: input.mode,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      organizer: input.organizer,
      organizer_id: organizerId,
      location: input.location,
      meeting_url: input.meetingUrl,
      capacity: input.capacity,
      status: 'published',
      accent,
    }).select('*').single()
    if (error) throw error
    return mapRow(data as Record<string, any>)
  }
  const event: CommunityEvent = { ...input, id: `local-${crypto.randomUUID()}`, attendeeCount: 0, status: 'published', accent }
  let events = demoEvents
  try { events = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? demoEvents } catch { /* use demo data */ }
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...events, event]))
  return event
}

export async function registerForEvent(eventId: string, userId?: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    if (!userId) throw new Error('Inicia sesión para confirmar tu asistencia.')
    const { error } = await supabase.from('event_registrations').insert({ event_id: eventId, user_id: userId })
    if (error && error.code !== '23505') throw error
    return
  }
  const key = 'agenda-comun-registrations-v1'
  const ids: string[] = JSON.parse(localStorage.getItem(key) ?? '[]')
  if (!ids.includes(eventId)) localStorage.setItem(key, JSON.stringify([...ids, eventId]))
}

export async function cancelRegistration(eventId: string, userId?: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    if (!userId || !supabase) throw new Error('Inicia sesión para cambiar tu asistencia.')
    const { error } = await supabase.from('event_registrations').delete().eq('event_id', eventId).eq('user_id', userId)
    if (error) throw error
    return
  }
  const key = 'agenda-comun-registrations-v1'
  const ids: string[] = JSON.parse(localStorage.getItem(key) ?? '[]')
  localStorage.setItem(key, JSON.stringify(ids.filter((id) => id !== eventId)))
}

export function getLocalRegistrations(): string[] {
  try { return JSON.parse(localStorage.getItem('agenda-comun-registrations-v1') ?? '[]') as string[] } catch { return [] }
}
