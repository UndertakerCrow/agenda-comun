import { describe, expect, it } from 'vitest'
import { addBogotaMonths, bogotaDateTimeToIso, bogotaKey, bogotaMonthGrid } from './bogota'
import { buildIcs, icsFileName } from './ics'
import { eventMatchesProposal, proposalById, proposals, readProposalId } from './proposals'
import { AppError, assertEventInput, meetingLinkError, nextFavoriteIds, readFavoriteIds, toUserMessage, validateEventDraft } from './validate'
import type { EventDraft } from './validate'

const future: EventDraft = {
  title: 'Círculo de archivo',
  description: 'Una sesión abierta para ordenar el archivo del barrio.',
  organizer: 'Casa Común',
  start: '2027-06-15T10:00',
  end: '2027-06-15T12:00',
  mode: 'Presencial',
  location: 'Casa Taller, Chapinero',
  meetingUrl: '',
  capacity: '',
}

describe('opciones de la propuesta', () => {
  it('ofrece tres alcances y deja en marcha solo la comunidad', () => {
    expect(proposals.map((item) => item.name)).toEqual(['Agenda personal', 'Agenda de comunidad', 'Agenda para organizaciones'])
    expect(new Set(proposals.map((item) => item.slogan)).size).toBe(3)
    expect(proposals.filter((item) => item.ready).map((item) => item.id)).toEqual(['comunidad'])
    expect(proposalById('comunidad').slogan).toBe('Un solo registro para coincidir.')
  })

  it('ignora una opción guardada que no existe', () => {
    expect(readProposalId(null)).toBe('comunidad')
    expect(readProposalId('organizacion')).toBe('organizacion')
    expect(readProposalId('otra')).toBe('comunidad')
  })
})

describe('fechas en hora de Bogotá', () => {
  it('convierte la hora de pared a UTC sin cambiar el día', () => {
    const iso = bogotaDateTimeToIso('2026-12-22T18:00')
    expect(iso).toBe('2026-12-22T23:00:00.000Z')
    expect(bogotaKey(new Date(iso))).toBe('2026-12-22')
  })

  it('rechaza el 31 de febrero y un cierre anterior al inicio', () => {
    expect(validateEventDraft({ ...future, start: '2027-02-31T10:00' }).start).toMatch(/válidas/)
    expect(validateEventDraft({ ...future, end: '2027-06-15T09:00' }).end).toMatch(/posterior/)
  })

  it('arma 42 días distintos y cambia de año al pasar diciembre', () => {
    const grid = bogotaMonthGrid(new Date('2026-12-10T17:00:00Z'))
    expect(grid).toHaveLength(42)
    expect(new Set(grid.map((day) => bogotaKey(day))).size).toBe(42)
    expect(bogotaKey(addBogotaMonths(new Date('2026-12-10T17:00:00Z'), 1))).toBe('2027-01-01')
  })
})

describe('nombres, enlaces y favoritos', () => {
  it('acepta un encuentro presencial completo', () => {
    expect(validateEventDraft(future)).toEqual({})
  })

  it('rechaza un nombre que es un enlace y un organizador sin letras', () => {
    expect(validateEventDraft({ ...future, title: 'https://spam.example/x' }).title).toMatch(/enlace/)
    expect(validateEventDraft({ ...future, organizer: '12345' }).organizer).toMatch(/nombre/)
  })

  it('exige una sala https y rechaza redes privadas o contraseñas en el enlace', () => {
    expect(meetingLinkError('http://meet.example.com/sala')).toMatch(/https/)
    expect(meetingLinkError('https://meet.example.com')).toMatch(/sala/)
    expect(meetingLinkError('https://user:pass@meet.example.com/sala')).toMatch(/contraseña/)
    expect(meetingLinkError('https://10.0.0.8/sala')).toMatch(/privada/)
    expect(meetingLinkError('javascript:alert(1)')).toMatch(/no es una reunión/)
    expect(meetingLinkError('https://meet.example.com/circulo-archivo')).toBeNull()
  })

  it('limpia favoritos rotos y no pasa de cien', () => {
    expect(readFavoriteIds('{')).toEqual([])
    expect(readFavoriteIds('["demo-1","demo-1","<script>","demo-2"]')).toEqual(['demo-1', 'demo-2'])
    const full = Array.from({ length: 100 }, (_, index) => `fav-${index}`)
    expect(nextFavoriteIds(full, 'fav-extra', true).error).toMatch(/100/)
    expect(nextFavoriteIds(['demo-1'], 'demo-1', true).ids).toEqual([])
    expect(nextFavoriteIds(['demo-1'], 'demo-9', false).error).toMatch(/No encontramos/)
  })

  it('traduce fallos de cupo y de red sin mostrar la excepción cruda', () => {
    expect(toUserMessage(new AppError('El cupo de este evento ya está completo.'), 'fallback')).toMatch(/cupo/)
    expect(toUserMessage(new Error('duplicate key value violates unique constraint'), 'fallback')).toMatch(/inscrito/)
    expect(toUserMessage(new Error('Failed to fetch'), 'fallback')).toMatch(/conexión/)
    expect(toUserMessage(new Error('syntax error at or near'), 'No se pudo guardar.')).toBe('No se pudo guardar.')
    expect(() => assertEventInput({
      title: 'https://solo.enlace',
      description: 'Descripción suficientemente larga para el registro.',
      category: 'Comunidad',
      mode: 'Presencial',
      startsAt: '2027-06-15T15:00:00.000Z',
      endsAt: '2027-06-15T17:00:00.000Z',
      organizer: 'Casa Común',
      location: 'Parque central',
      meetingUrl: null,
      capacity: null,
    })).toThrow(AppError)
  })
})

describe('vista personal y archivo ICS', () => {
  it('la vista personal deja fuera los eventos ajenos', () => {
    const viewer = { organizerIds: ['device-1'], registrationIds: ['demo-2'] }
    expect(eventMatchesProposal('personal', { id: 'demo-1', organizerId: null }, viewer)).toBe(false)
    expect(eventMatchesProposal('personal', { id: 'demo-2', organizerId: null }, viewer)).toBe(true)
    expect(eventMatchesProposal('personal', { id: 'local-1', organizerId: 'device-1' }, viewer)).toBe(true)
    expect(eventMatchesProposal('comunidad', { id: 'demo-1', organizerId: null }, viewer)).toBe(true)
  })

  it('el ICS no revela el enlace si la persona no está autorizada', () => {
    const hidden = buildIcs({
      id: 'demo-2',
      title: 'Taller, abierto',
      description: 'Una línea\ny otra',
      startsAt: '2026-12-22T23:00:00.000Z',
      endsAt: '2026-12-23T00:30:00.000Z',
      location: null,
      meetingUrl: 'https://meet.example.com/sala',
      includeMeetingLink: false,
      now: new Date('2026-12-10T17:00:00.000Z'),
    })
    expect(hidden).not.toContain('meet.example.com')
    expect(hidden).toContain('SUMMARY:Taller\\, abierto')
    expect(hidden).toContain('DTSTART:20261222T230000Z')
    expect(hidden.endsWith('\r\n')).toBe(true)
    expect(hidden.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true)
  })

  it('el ICS incluye el enlace solo cuando corresponde y dobla las líneas largas', () => {
    const shown = buildIcs({
      id: 'demo-2',
      title: 'Taller',
      description: 'Descripción '.repeat(20),
      startsAt: '2026-12-22T23:00:00.000Z',
      endsAt: '2026-12-23T00:30:00.000Z',
      location: 'Sala 2',
      meetingUrl: 'https://meet.example.com/sala',
      includeMeetingLink: true,
      now: new Date('2026-12-10T17:00:00.000Z'),
    })
    expect(shown.replace(/\r\n /g, '')).toContain('https://meet.example.com/sala')
    expect(shown).toContain('\r\n ')
    expect(icsFileName('Café de ideas')).toBe('cafe-de-ideas.ics')
    expect(icsFileName('***')).toBe('evento.ics')
  })
})
