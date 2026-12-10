export type ProposalId = 'personal' | 'comunidad' | 'organizacion'

export type Proposal = {
  id: ProposalId
  kicker: string
  name: string
  slogan: string
  detail: string
  includes: string
  ready: boolean
  badge: string
}

export const proposals: Proposal[] = [
  {
    id: 'personal',
    kicker: '01',
    name: 'Agenda personal',
    slogan: 'Tu tiempo, sin perder el hilo.',
    detail: 'Eventos privados, un calendario propio y el recordatorio en este dispositivo.',
    includes: 'Muestra solo lo que publicas o aquello a lo que te inscribes.',
    ready: false,
    badge: 'TU VISTA',
  },
  {
    id: 'comunidad',
    kicker: '02',
    name: 'Agenda de comunidad',
    slogan: 'Un solo registro para coincidir.',
    detail: 'Presencial, virtual e híbrido, con cupo, inscripción y enlace para quien ya está dentro.',
    includes: 'Es la opción en marcha: calendario, filtros, guardados y archivo ICS.',
    ready: true,
    badge: 'EN MARCHA',
  },
  {
    id: 'organizacion',
    kicker: '03',
    name: 'Agenda para organizaciones',
    slogan: 'Varios equipos, las mismas reglas.',
    detail: 'Más de una comunidad, con roles y permisos, sin rehacer el registro.',
    includes: 'Queda preparada en el esquema. No es un segundo producto.',
    ready: false,
    badge: 'SIGUIENTE',
  },
]

const IDS = new Set<ProposalId>(['personal', 'comunidad', 'organizacion'])

export function readProposalId(raw: string | null): ProposalId {
  return raw !== null && IDS.has(raw as ProposalId) ? (raw as ProposalId) : 'comunidad'
}

export function proposalById(id: ProposalId): Proposal {
  return proposals.find((item) => item.id === id) ?? proposals[1]
}

export function eventMatchesProposal(proposalId: ProposalId, event: { id: string; organizerId: string | null }, viewer: { organizerIds: Array<string | null | undefined>; registrationIds: string[] }): boolean {
  if (proposalId !== 'personal') return true
  const organizers = viewer.organizerIds.filter((id): id is string => Boolean(id))
  return (event.organizerId !== null && organizers.includes(event.organizerId)) || viewer.registrationIds.includes(event.id)
}
