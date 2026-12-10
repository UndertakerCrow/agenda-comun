export type EventMode = 'Presencial' | 'Virtual' | 'Híbrido'
export type EventCategory = 'Comunidad' | 'Taller' | 'Reunión' | 'Cultura' | 'Aprendizaje'

export type CommunityEvent = {
  id: string
  title: string
  description: string
  category: EventCategory
  mode: EventMode
  startsAt: string
  endsAt: string
  organizer: string
  organizerId: string | null
  location: string | null
  meetingUrl: string | null
  hasMeetingLink: boolean
  capacity: number | null
  attendeeCount: number
  status: 'published' | 'cancelled'
  accent: 'mint' | 'lavender' | 'amber' | 'blue'
}

export type NewEventInput = Omit<CommunityEvent, 'id' | 'attendeeCount' | 'status' | 'accent' | 'organizerId' | 'hasMeetingLink'>
