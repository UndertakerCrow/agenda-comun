import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDownUp, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Compass, Heart, LogIn, LogOut, MapPin, Menu, Plus, Search, Sparkles, TicketCheck, Users, X } from 'lucide-react'
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { addBogotaMonths, bogotaDateTimeInput, bogotaDateTimeToIso, bogotaKey, bogotaMonthGrid, bogotaParts } from './lib/bogota'
import { attachMeetingLinks, cancelRegistration, createEvent, demoEvents, getEvents, getLocalOrganizerId, getLocalRegistrations, getMyRegistrations, registerForEvent } from './lib/events'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { buildIcs, icsFileName } from './lib/ics'
import { eventMatchesProposal, proposalById, proposals, readProposalId, type ProposalId } from './lib/proposals'
import { nextFavoriteIds, readFavoriteIds, toUserMessage, validateEventDraft } from './lib/validate'
import type { CommunityEvent, EventCategory, EventMode, NewEventInput } from './types'

type Tab = 'agenda' | 'eventos' | 'favoritos'
type Toast = { text: string; kind: 'success' | 'error' } | null
const categories: Array<'Todo' | EventCategory> = ['Todo', 'Comunidad', 'Taller', 'Reunión', 'Cultura', 'Aprendizaje']
const weekdays = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM']
const FAVORITES_KEY = 'agenda-comun-favorites-v1'
const PROPOSAL_KEY = 'agenda-comun-proposal'

const dateLabel = (value: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', ...options }).format(new Date(value))
const timeLabel = (value: string) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
const sentence = (value: string) => value.charAt(0).toLocaleUpperCase('es') + value.slice(1)
const monthLabel = (date: Date) => sentence(new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', month: 'long', year: 'numeric' }).format(date))

function saveFavorites(ids: string[]) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids))
  } catch {
    return false
  }
  return true
}

function App() {
  const [events, setEvents] = useState<CommunityEvent[]>(() => (isSupabaseConfigured ? [] : demoEvents.map((event) => ({ ...event }))))
  const [loading, setLoading] = useState(true)
  const [month, setMonth] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState(() => new Date())
  const [tab, setTab] = useState<Tab>('agenda')
  const [category, setCategory] = useState<'Todo' | EventCategory>('Todo')
  const [query, setQuery] = useState('')
  const [newestFirst, setNewestFirst] = useState(false)
  const [favorites, setFavorites] = useState<string[]>(() => readFavoriteIds(localStorage.getItem(FAVORITES_KEY)))
  const [registrations, setRegistrations] = useState<string[]>(() => (isSupabaseConfigured ? [] : getLocalRegistrations()))
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [toast, setToast] = useState<Toast>(null)
  const [user, setUser] = useState<User | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [proposalId, setProposalId] = useState<ProposalId>(() => readProposalId(localStorage.getItem(PROPOSAL_KEY)))
  const localOrganizerId = useMemo(() => getLocalOrganizerId(), [])
  const proposal = proposalById(proposalId)

  function notify(text: string, kind: 'success' | 'error' = 'success') {
    setToast({ text, kind })
  }

  async function loadAgenda(currentUser: User | null) {
    const data = await getEvents()
    const withLinks = currentUser ? await attachMeetingLinks(data) : data.map((event) => (isSupabaseConfigured ? { ...event, meetingUrl: null } : event))
    setEvents(withLinks)
    if (isSupabaseConfigured) setRegistrations(currentUser ? await getMyRegistrations(currentUser.id) : [])
    else setRegistrations(getLocalRegistrations())
    setLoadError(null)
  }

  useEffect(() => {
    let alive = true
    async function boot() {
      let sessionUser: User | null = null
      if (supabase) {
        const { data } = await supabase.auth.getSession()
        sessionUser = data.session?.user ?? null
        if (alive) setUser(sessionUser)
      }
      try {
        await loadAgenda(sessionUser)
      } catch (error) {
        if (!alive) return
        const message = toUserMessage(error, 'No pudimos cargar Supabase. Mostramos la agenda de demostración.')
        setEvents(demoEvents.map((event) => ({ ...event })))
        setLoadError(message)
        notify(message, 'error')
      } finally {
        if (alive) setLoading(false)
      }
    }
    void boot()
    if (!supabase) return () => { alive = false }
    const { data: listener } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      const sessionUser = session?.user ?? null
      setUser(sessionUser)
      loadAgenda(sessionUser).catch((error: unknown) => {
        notify(toUserMessage(error, 'No pudimos actualizar la agenda.'), 'error')
      })
    })
    return () => { alive = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        document.getElementById('event-search')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const visibleEvents = useMemo(() => {
    const filtered = events.filter((event) => {
      if (event.status !== 'published') return false
      if (!eventMatchesProposal(proposalId, event, { organizerIds: [localOrganizerId, user?.id], registrationIds: registrations })) return false
      if (tab === 'favoritos' && !favorites.includes(event.id)) return false
      if (category !== 'Todo' && event.category !== category) return false
      const text = `${event.title} ${event.description} ${event.organizer} ${event.category} ${event.location ?? ''}`.toLocaleLowerCase('es')
      return text.includes(query.trim().toLocaleLowerCase('es'))
    })
    return filtered.sort((a, b) => (newestFirst ? -1 : 1) * (new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()))
  }, [events, tab, favorites, category, query, newestFirst, proposalId, localOrganizerId, user, registrations])

  const selectedDayEvents = visibleEvents.filter((event) => bogotaKey(new Date(event.startsAt)) === bogotaKey(selectedDay))
  const upcoming = visibleEvents.filter((event) => new Date(event.startsAt).getTime() >= Date.now() - 60 * 60 * 1000).slice(0, 4)
  const days = useMemo(() => bogotaMonthGrid(month), [month])
  const daysWithEvents = new Set(visibleEvents.map((event) => bogotaKey(new Date(event.startsAt))))
  const monthCount = events.filter((event) => {
    const parts = bogotaParts(new Date(event.startsAt))
    const current = bogotaParts(month)
    return parts.month === current.month && parts.year === current.year && event.status === 'published'
  }).length
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null
  const shortcut = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K'

  function toggleFavorite(eventId: string) {
    const result = nextFavoriteIds(favorites, eventId, events.some((event) => event.id === eventId))
    if (result.error) {
      notify(result.error, 'error')
      return
    }
    if (!saveFavorites(result.ids)) {
      notify('No pudimos guardar el favorito en este navegador.', 'error')
      return
    }
    setFavorites(result.ids)
    notify(result.message)
  }

  async function toggleRegistration(event: CommunityEvent) {
    if (busyId) return
    const registered = registrations.includes(event.id)
    if (!registered && new Date(event.endsAt).getTime() < Date.now()) {
      notify('Este evento ya terminó.', 'error')
      return
    }
    if (!registered && event.capacity != null && event.attendeeCount >= event.capacity) {
      notify('El cupo de este evento ya está completo.', 'error')
      return
    }
    setBusyId(event.id)
    try {
      if (registered) await cancelRegistration(event.id, user?.id)
      else await registerForEvent(event.id, user?.id)
      await loadAgenda(user)
      notify(registered ? 'Cancelamos tu asistencia.' : 'Tu lugar está confirmado.')
    } catch (error) {
      const message = toUserMessage(error, 'No se pudo actualizar tu asistencia.')
      if (message.includes('Inicia sesión')) setAuthOpen(true)
      else notify(message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function handleCreate(input: NewEventInput) {
    const created = await createEvent(input, user?.id)
    await loadAgenda(user)
    setCreateOpen(false)
    setCategory('Todo')
    setTab('eventos')
    setSelectedEventId(created.id)
    notify(isSupabaseConfigured ? 'Evento publicado en la agenda.' : 'Evento guardado en este dispositivo. Conecta Supabase para compartirlo.')
  }

  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) notify('No pudimos cerrar la sesión. Inténtalo otra vez.', 'error')
    else notify('Sesión cerrada.')
  }

  function chooseProposal(id: ProposalId) {
    setProposalId(id)
    try {
      localStorage.setItem(PROPOSAL_KEY, id)
    } catch {
      notify('No pudimos recordar esa opción en este navegador.', 'error')
    }
  }

  async function retryLoad() {
    setRetrying(true)
    try {
      await loadAgenda(user)
      notify('La agenda volvió a cargar.')
    } catch (error) {
      const message = toUserMessage(error, 'Seguimos sin conexión. La agenda visible no se borró.')
      setLoadError(message)
      notify(message, 'error')
    } finally {
      setRetrying(false)
    }
  }

  function openTab(next: Tab) {
    setTab(next)
    setMobileNavOpen(false)
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#agenda-content">Saltar al contenido</a>
      <header className="topbar">
        <a className="brand" href="#inicio">
          <span className="brand-mark" aria-hidden="true">AC</span>
          <span className="brand-copy"><strong>Agenda Común</strong><small>REGISTRO DE ENCUENTROS</small></span>
        </a>
        <button className="mobile-menu icon-button" type="button" aria-expanded={mobileNavOpen} aria-label={mobileNavOpen ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setMobileNavOpen((open) => !open)}><Menu size={20} /></button>
        <nav className={mobileNavOpen ? 'main-nav is-open' : 'main-nav'} aria-label="Secciones">
          <button className={tab === 'agenda' ? 'nav-link active' : 'nav-link'} type="button" aria-current={tab === 'agenda' ? 'page' : undefined} onClick={() => openTab('agenda')}>Agenda</button>
          <button className={tab === 'eventos' ? 'nav-link active' : 'nav-link'} type="button" aria-current={tab === 'eventos' ? 'page' : undefined} onClick={() => openTab('eventos')}>Explorar</button>
          <button className={tab === 'favoritos' ? 'nav-link active' : 'nav-link'} type="button" aria-current={tab === 'favoritos' ? 'page' : undefined} onClick={() => openTab('favoritos')}>Guardados <span className="saved-count">{String(favorites.length).padStart(2, '0')}</span></button>
        </nav>
        <div className="top-actions">
          {user ? (
            <button className="account-button" type="button" onClick={signOut}>
              <span className="avatar">{(user.email?.[0] ?? 'U').toUpperCase()}</span>
              <span className="account-name">{user.email?.split('@')[0]}</span>
              <LogOut size={15} />
              <span className="sr-only">Cerrar sesión</span>
            </button>
          ) : (
            <button className="login-button" type="button" onClick={() => setAuthOpen(true)}><LogIn size={15} /> Ingresar</button>
          )}
          <button className="publish-button" type="button" onClick={() => setCreateOpen(true)}><Plus size={16} /> Publicar</button>
        </div>
      </header>

      {!isSupabaseConfigured && (
        <p className="config-banner" role="status">Modo demostración en este navegador. Para la agenda compartida, pega en <code>.env.local</code> la URL del proyecto y la clave publishable. No uses la clave secreta.</p>
      )}
      {loadError && (
        <p className="config-banner load-error" role="alert">{loadError} <button type="button" onClick={() => void retryLoad()} disabled={retrying}>{retrying ? 'Reintentando…' : 'Reintentar'}</button></p>
      )}

      <main id="inicio">
        <section className="hero-grid">
          <div className="hero-copy">
            <p className="eyebrow"><span className="eyebrow-square" /> ARCHIVO COMUNITARIO <span className="eyebrow-rule" /> <span>BOGOTÁ / 04°36′ N</span></p>
            <h1>{proposal.slogan}</h1>
            <p className="hero-lede">{proposal.detail}</p>
            <div className="hero-actions">
              <button className="button-dark" type="button" onClick={() => { setTab('eventos'); document.getElementById('agenda-content')?.scrollIntoView({ behavior: 'smooth' }) }}>Ver encuentros <ArrowRight size={16} /></button>
              <p className="hero-note"><span className="status-pulse" /> {events.length} eventos en el registro</p>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-frame">
              <span className="art-kicker">HOJA DE TIEMPO</span>
              <strong>{new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit' }).format(new Date())}</strong>
              <em>{new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', month: 'long', year: 'numeric' }).format(new Date())}</em>
              <span className="art-serial">ZONA AMERICA/BOGOTA · UTC−05</span>
            </div>
          </div>
        </section>

        <section className="proposal-section" aria-labelledby="proposal-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span className="eyebrow-square" /> LA PROPUESTA</p>
              <h2 id="proposal-title">Tres alcances. Un solo registro.</h2>
            </div>
          </div>
          <div className="proposal-grid" role="radiogroup" aria-label="Opciones de la agenda">
            {proposals.map((item) => (
              <button key={item.id} className={item.id === proposalId ? 'proposal-card is-selected' : 'proposal-card'} type="button" role="radio" aria-checked={item.id === proposalId} onClick={() => chooseProposal(item.id)}>
                <span className="panel-kicker">{item.kicker} · {item.badge}</span>
                <strong>{item.name}</strong>
                <em>{item.slogan}</em>
                <span>{item.detail}</span>
              </button>
            ))}
          </div>
          <p className="proposal-note">{proposal.includes}</p>
        </section>

        <section className="agenda-section" id="agenda-content">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span className="eyebrow-square" /> {tab === 'favoritos' ? 'COLECCIÓN LOCAL' : tab === 'eventos' ? 'CATÁLOGO' : 'VISTA DE MES'}</p>
              <h2>{tab === 'favoritos' ? 'Eventos guardados en este navegador.' : tab === 'eventos' ? 'Todos los encuentros publicados.' : 'Elige un día y revisa qué coincide.'}</h2>
            </div>
            <p className="section-meta"><span className="meta-number">{String(visibleEvents.length).padStart(2, '0')}</span><span>VISIBLES<br />CON ESTE FILTRO</span></p>
          </div>

          <div className="toolbar">
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <input id="event-search" aria-label="Buscar eventos" placeholder="Busca por nombre, lugar o quien organiza" value={query} onChange={(event) => setQuery(event.target.value)} />
              {query ? <button className="search-clear" type="button" aria-label="Limpiar búsqueda" onClick={() => setQuery('')}>Limpiar</button> : <kbd>{shortcut}</kbd>}
            </label>
            <div className="filter-scroller" role="toolbar" aria-label="Filtrar por categoría">
              {categories.map((item) => (
                <button key={item} className={category === item ? 'filter-chip selected' : 'filter-chip'} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
              ))}
            </div>
            <button className="sort-button" type="button" aria-pressed={newestFirst} onClick={() => setNewestFirst((value) => !value)}>
              <ArrowDownUp size={15} /> {newestFirst ? 'Más lejanos' : 'Más próximos'}
            </button>
          </div>

          {tab === 'agenda' && (
            <div className="content-grid">
              <section className="calendar-panel" aria-label="Calendario mensual, hora de Bogotá">
                <div className="calendar-head">
                  <div>
                    <p className="panel-kicker">CALENDARIO</p>
                    <h3>{monthLabel(month)}</h3>
                  </div>
                  <div className="calendar-controls">
                    <button className="icon-button" type="button" aria-label="Mes anterior" onClick={() => setMonth((date) => addBogotaMonths(date, -1))}><ChevronLeft size={18} /></button>
                    <button className="today-button" type="button" onClick={() => { const today = new Date(); setMonth(today); setSelectedDay(today) }}>Hoy</button>
                    <button className="icon-button" type="button" aria-label="Mes siguiente" onClick={() => setMonth((date) => addBogotaMonths(date, 1))}><ChevronRight size={18} /></button>
                  </div>
                </div>
                <div className="weekday-row">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
                <div className="date-grid">
                  {days.map((date) => {
                    const key = bogotaKey(date)
                    const inMonth = bogotaParts(date).month === bogotaParts(month).month
                    const selected = key === bogotaKey(selectedDay)
                    const today = key === bogotaKey(new Date())
                    const hasEvents = daysWithEvents.has(key)
                    return (
                      <button key={key} className={`date-cell${inMonth ? '' : ' outside'}${selected ? ' chosen' : ''}${today ? ' today' : ''}`} type="button" aria-pressed={selected} aria-label={`${dateLabel(date.toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}${hasEvents ? ', con eventos' : ''}`} onClick={() => setSelectedDay(date)}>
                        <span>{bogotaParts(date).day}</span>
                        {hasEvents && <i />}
                      </button>
                    )
                  })}
                </div>
                <p className="calendar-foot"><span className="calendar-legend"><i /> Día con actividad</span><span>{monthCount} este mes</span></p>
              </section>

              <section className="day-agenda" aria-live="polite">
                <div className="day-heading">
                  <div>
                    <p className="panel-kicker">{dateLabel(selectedDay.toISOString(), { weekday: 'long' }).toUpperCase()}</p>
                    <h3>{dateLabel(selectedDay.toISOString(), { day: 'numeric', month: 'long' })}</h3>
                  </div>
                </div>
                {selectedDayEvents.length ? (
                  <div className="day-event-list">
                    {selectedDayEvents.map((event) => (
                      <EventCard key={event.id} event={event} favorite={favorites.includes(event.id)} registered={registrations.includes(event.id)} busy={busyId === event.id} onFavorite={toggleFavorite} onRegister={toggleRegistration} onOpen={setSelectedEventId} compact />
                    ))}
                  </div>
                ) : (
                  <div className="empty-day">
                    <strong>Este día no tiene eventos con el filtro actual.</strong>
                    <button type="button" onClick={() => setCreateOpen(true)}>Proponer un evento <ArrowUpRight size={14} /></button>
                  </div>
                )}
              </section>
            </div>
          )}

          <section className="upcoming-section">
            <div className="subsection-heading">
              <div>
                <p className="panel-kicker">{tab === 'favoritos' ? 'EN ESTE NAVEGADOR' : 'LISTA'}</p>
                <h3>{tab === 'favoritos' ? 'Lo que marcaste para volver.' : 'Próximos en la lista.'}</h3>
              </div>
              {tab !== 'eventos' && <button className="text-link" type="button" onClick={() => setTab('eventos')}>Ver el catálogo <ArrowRight size={15} /></button>}
            </div>
            {loading ? <p className="loading-row">Cargando la agenda…</p> : visibleEvents.length ? (
              <div className="event-grid">
                {(tab === 'agenda' ? upcoming : visibleEvents).map((event) => (
                  <EventCard key={event.id} event={event} favorite={favorites.includes(event.id)} registered={registrations.includes(event.id)} busy={busyId === event.id} onFavorite={toggleFavorite} onRegister={toggleRegistration} onOpen={setSelectedEventId} />
                ))}
              </div>
            ) : (
              <div className="empty-list">
                <Compass size={22} />
                <strong>{tab === 'favoritos' ? 'Todavía no hay guardados.' : proposalId === 'personal' ? 'Tu vista personal está vacía.' : 'Ningún evento coincide.'}</strong>
                <span>{tab === 'favoritos' ? 'Usa el corazón de una ficha. Se guarda solo en este navegador.' : proposalId === 'personal' ? 'Publica un encuentro o inscríbete en uno. La agenda de comunidad sigue teniendo el resto.' : 'Prueba otra categoría o limpia la búsqueda.'}</span>
                {query && <button type="button" className="text-link" onClick={() => setQuery('')}>Limpiar búsqueda</button>}
              </div>
            )}
          </section>
        </section>
      </main>

      <footer className="site-footer">
        <p><strong>Agenda Común</strong> · archivo local de encuentros</p>
        <p>Hora de Bogotá · sin sincronizar calendarios externos</p>
      </footer>

      {createOpen && <CreateEventModal onClose={() => setCreateOpen(false)} onSubmit={handleCreate} onError={(message) => notify(message, 'error')} />}
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
      {selectedEvent && (
        <EventModal
          event={selectedEvent}
          isFavorite={favorites.includes(selectedEvent.id)}
          isRegistered={registrations.includes(selectedEvent.id)}
          canSeeMeeting={registrations.includes(selectedEvent.id) || selectedEvent.organizerId === user?.id || selectedEvent.organizerId === localOrganizerId}
          busy={busyId === selectedEvent.id}
          onClose={() => setSelectedEventId(null)}
          onFavorite={() => toggleFavorite(selectedEvent.id)}
          onRegister={() => toggleRegistration(selectedEvent)}
        />
      )}
      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          <span>{toast.kind === 'success' ? <Check size={14} /> : <X size={14} />}</span>
          {toast.text}
          <button type="button" aria-label="Cerrar aviso" onClick={() => setToast(null)}><X size={14} /></button>
        </div>
      )}
    </div>
  )
}

function EventCard({ event, favorite, registered, busy, onFavorite, onRegister, onOpen, compact = false }: {
  event: CommunityEvent
  favorite: boolean
  registered: boolean
  busy: boolean
  onFavorite: (id: string) => void
  onRegister: (event: CommunityEvent) => void
  onOpen: (id: string) => void
  compact?: boolean
}) {
  const full = event.capacity != null && event.attendeeCount >= event.capacity && !registered
  const ended = new Date(event.endsAt).getTime() < Date.now()
  return (
    <article className={`event-card accent-${event.accent}${compact ? ' compact' : ''}`}>
      <p className="event-date"><span>{new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit' }).format(new Date(event.startsAt))}</span><small>{new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', month: 'short' }).format(new Date(event.startsAt)).replace('.', '')}</small></p>
      <div className="event-main">
        <p className="event-meta"><span className="category-label">{event.category}</span><span className={`mode-pill mode-${event.mode}`}>{event.mode}</span></p>
        <button className="event-title-button" type="button" onClick={() => onOpen(event.id)}><h4>{event.title}</h4><ArrowUpRight size={15} /></button>
        {!compact && <p className="event-description">{event.description}</p>}
        <p className="event-info"><span><Clock3 size={13} /> {timeLabel(event.startsAt)}</span><span>{event.mode === 'Virtual' ? <Compass size={13} /> : <MapPin size={13} />} {event.location ?? 'En línea'}</span></p>
        <div className="event-card-foot">
          <span className="attendee-count"><Users size={13} /> {event.attendeeCount}{event.capacity ? ` / ${event.capacity}` : ''}</span>
          <button className={registered ? 'rsvp-button registered' : 'rsvp-button'} type="button" disabled={busy || (!registered && (full || ended))} onClick={() => onRegister(event)}>
            {registered ? <><Check size={14} /> Inscrito</> : ended ? 'Ya terminó' : full ? 'Cupo lleno' : <><TicketCheck size={14} /> Me apunto</>}
          </button>
        </div>
      </div>
      <button className={favorite ? 'favorite-button is-favorite' : 'favorite-button'} type="button" aria-pressed={favorite} aria-label={favorite ? `Quitar ${event.title} de guardados` : `Guardar ${event.title}`} onClick={() => onFavorite(event.id)}>
        <Heart size={16} fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </article>
  )
}

function ModalFrame({ titleId, children, onClose, wide = false }: { titleId: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className={wide ? 'modal modal-wide' : 'modal'} role="dialog" aria-modal="true" aria-labelledby={titleId}>{children}</section>
    </div>
  )
}

function CreateEventModal({ onClose, onSubmit, onError }: { onClose: () => void; onSubmit: (event: NewEventInput) => Promise<void>; onError: (message: string) => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<EventMode>('Presencial')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<EventCategory>('Comunidad')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [organizer, setOrganizer] = useState('')
  const [location, setLocation] = useState('')
  const [meetingUrl, setMeetingUrl] = useState('')
  const [capacity, setCapacity] = useState('')
  const categoriesForSelect: EventCategory[] = ['Comunidad', 'Taller', 'Reunión', 'Cultura', 'Aprendizaje']
  const minStart = bogotaDateTimeInput(new Date(Date.now() + 5 * 60 * 1000))

  function clearError(field: string) {
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const draft = { title, description, organizer, start, end, mode, location, meetingUrl, capacity }
    const nextErrors = validateEventDraft(draft)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    setBusy(true)
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        category,
        mode,
        startsAt: bogotaDateTimeToIso(start),
        endsAt: bogotaDateTimeToIso(end),
        organizer: organizer.trim(),
        location: mode === 'Virtual' ? null : location.trim(),
        meetingUrl: mode === 'Presencial' ? null : meetingUrl.trim(),
        capacity: capacity.trim() ? Number(capacity.trim()) : null,
      })
    } catch (error) {
      onError(toUserMessage(error, 'No se pudo crear el evento.'))
      if (toUserMessage(error, '').includes('Inicia sesión')) onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalFrame titleId="create-title" onClose={onClose} wide>
      <div className="modal-topline"><p className="panel-kicker">NUEVO REGISTRO</p><button className="icon-button" type="button" aria-label="Cerrar publicación" onClick={onClose}><X size={18} /></button></div>
      <h2 id="create-title">Publicar un encuentro</h2>
      <p className="modal-intro">Los campos con asterisco son obligatorios. Las fechas usan la hora de Bogotá y se guardan en hora universal.</p>
      <form className="event-form" onSubmit={submit} noValidate>
        <label className="span-two">Nombre del evento *
          <input autoFocus maxLength={90} value={title} aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'err-title' : undefined} onChange={(event) => { setTitle(event.target.value); clearError('title') }} placeholder="Taller abierto de archivo barrial" />
          {errors.title && <small id="err-title">{errors.title}</small>}
        </label>
        <label className="span-two">Descripción *
          <textarea rows={3} maxLength={500} value={description} aria-invalid={Boolean(errors.description)} aria-describedby="desc-hint" onChange={(event) => { setDescription(event.target.value); clearError('description') }} placeholder="Qué va a pasar, para quién y qué conviene llevar." />
          <small id="desc-hint">{errors.description || `${description.trim().length}/500`}</small>
        </label>
        <label>Categoría
          <select value={category} onChange={(event) => setCategory(event.target.value as EventCategory)}>{categoriesForSelect.map((item) => <option key={item}>{item}</option>)}</select>
        </label>
        <label>Modalidad
          <select value={mode} onChange={(event) => { const next = event.target.value as EventMode; setMode(next); if (next === 'Virtual') clearError('location'); if (next === 'Presencial') clearError('meetingUrl') }}>{(['Presencial', 'Virtual', 'Híbrido'] as EventMode[]).map((item) => <option key={item}>{item}</option>)}</select>
        </label>
        <label>Inicio *
          <input type="datetime-local" min={minStart} value={start} aria-invalid={Boolean(errors.start)} aria-describedby={errors.start ? 'err-start' : undefined} onChange={(event) => { setStart(event.target.value); clearError('start') }} />
          {errors.start && <small id="err-start">{errors.start}</small>}
        </label>
        <label>Cierre *
          <input type="datetime-local" min={start || minStart} value={end} aria-invalid={Boolean(errors.end)} aria-describedby={errors.end ? 'err-end' : undefined} onChange={(event) => { setEnd(event.target.value); clearError('end') }} />
          {errors.end && <small id="err-end">{errors.end}</small>}
        </label>
        <label>Organiza *
          <input maxLength={60} value={organizer} aria-invalid={Boolean(errors.organizer)} aria-describedby={errors.organizer ? 'err-organizer' : undefined} onChange={(event) => { setOrganizer(event.target.value); clearError('organizer') }} placeholder="Nombre de la persona o del colectivo" />
          {errors.organizer && <small id="err-organizer">{errors.organizer}</small>}
        </label>
        <label>Cupo
          <input inputMode="numeric" value={capacity} aria-invalid={Boolean(errors.capacity)} aria-describedby={errors.capacity ? 'err-capacity' : 'cap-hint'} onChange={(event) => { setCapacity(event.target.value); clearError('capacity') }} placeholder="Vacío si no hay límite" />
          <small id={errors.capacity ? 'err-capacity' : 'cap-hint'}>{errors.capacity || 'Número entero. Vacío significa sin límite.'}</small>
        </label>
        {mode !== 'Virtual' && (
          <label className="span-two">Lugar *
            <input maxLength={120} value={location} aria-invalid={Boolean(errors.location)} aria-describedby={errors.location ? 'err-location' : undefined} onChange={(event) => { setLocation(event.target.value); clearError('location') }} placeholder="Espacio y barrio" />
            {errors.location && <small id="err-location">{errors.location}</small>}
          </label>
        )}
        {mode !== 'Presencial' && (
          <label className="span-two">Enlace de reunión *
            <input type="url" inputMode="url" maxLength={300} value={meetingUrl} aria-invalid={Boolean(errors.meetingUrl)} aria-describedby={errors.meetingUrl ? 'err-link' : 'link-hint'} onChange={(event) => { setMeetingUrl(event.target.value); clearError('meetingUrl') }} placeholder="https://meet.example.com/sala-comun" />
            <small id={errors.meetingUrl ? 'err-link' : 'link-hint'}>{errors.meetingUrl || 'https, con sala o código. No pegues contraseñas dentro del enlace.'}</small>
          </label>
        )}
        <div className="form-footer span-two">
          <Sparkles size={14} aria-hidden="true" />
          <span>{isSupabaseConfigured ? 'Se publicará en la agenda compartida.' : 'Se guardará solo en este dispositivo.'}</span>
          <button className="button-dark" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Publicar evento'}</button>
        </div>
      </form>
    </ModalFrame>
  )
}

function AuthModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) || value.length > 120) {
      setError('Escribe un correo válido, con dominio incluido.')
      return
    }
    if (!supabase) {
      setError('El ingreso se activa cuando .env.local tiene la URL y la clave publishable.')
      return
    }
    setBusy(true)
    setError('')
    const { error: authError } = await supabase.auth.signInWithOtp({ email: value, options: { emailRedirectTo: window.location.origin } })
    setBusy(false)
    if (authError) {
      setError('No pudimos enviar el enlace. Revisa el correo o la configuración de Auth en Supabase.')
      return
    }
    setSent(true)
  }

  return (
    <ModalFrame titleId="auth-title" onClose={onClose}>
      <div className="modal-topline"><p className="panel-kicker">ACCESO</p><button className="icon-button" type="button" aria-label="Cerrar ingreso" onClick={onClose}><X size={18} /></button></div>
      <h2 id="auth-title">{sent ? 'Revisa tu correo' : 'Entrar a la agenda'}</h2>
      <p className="modal-intro">{sent ? 'Abre el enlace desde este mismo navegador. Si no llega, espera un minuto y revisa el correo no deseado.' : 'Enviamos un enlace de un solo uso. No hace falta contraseña.'}</p>
      {!sent && (
        <form className="auth-form" onSubmit={submit} noValidate>
          <label>Correo electrónico
            <input type="email" autoFocus autoComplete="email" value={email} aria-invalid={Boolean(error)} onChange={(event) => setEmail(event.target.value)} placeholder="tu@correo.com" />
            {error && <small>{error}</small>}
          </label>
          <button className="button-dark" type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar enlace'}</button>
        </form>
      )}
      {sent && <button className="button-dark" type="button" onClick={onClose}>Entendido</button>}
    </ModalFrame>
  )
}

function EventModal({ event, isFavorite, isRegistered, canSeeMeeting, busy, onClose, onFavorite, onRegister }: {
  event: CommunityEvent
  isFavorite: boolean
  isRegistered: boolean
  canSeeMeeting: boolean
  busy: boolean
  onClose: () => void
  onFavorite: () => void
  onRegister: () => void
}) {
  const full = event.capacity != null && event.attendeeCount >= event.capacity && !isRegistered
  const ended = new Date(event.endsAt).getTime() < Date.now()
  const [confirmCancel, setConfirmCancel] = useState(false)
  const when = `${dateLabel(event.startsAt, { weekday: 'long', day: 'numeric', month: 'long' })} · ${timeLabel(event.startsAt)} a ${timeLabel(event.endsAt)}`

  function downloadCalendar() {
    const ics = buildIcs({
      id: event.id,
      title: event.title,
      description: event.description,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      location: event.location,
      meetingUrl: event.meetingUrl,
      includeMeetingLink: canSeeMeeting,
    })
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = icsFileName(event.title)
    anchor.click()
    URL.revokeObjectURL(url)
  }

  function requestRegistration() {
    if (isRegistered && !confirmCancel) {
      setConfirmCancel(true)
      return
    }
    setConfirmCancel(false)
    onRegister()
  }

  return (
    <ModalFrame titleId="event-title" onClose={onClose} wide>
      <div className={`event-modal-cover accent-${event.accent}`}>
        <p className="panel-kicker">{event.category} / {event.mode}</p>
        <button className="icon-button" type="button" aria-label="Cerrar ficha" onClick={onClose}><X size={18} /></button>
        <h2 id="event-title">{event.title}</h2>
      </div>
      <div className="event-modal-body">
        <p>{event.description}</p>
        <dl className="event-detail-grid">
          <div><dt>Cuándo</dt><dd><Clock3 size={15} /> {when}</dd></div>
          <div><dt>Dónde</dt><dd>{event.mode === 'Virtual' ? <Compass size={15} /> : <MapPin size={15} />} {event.location ?? 'En línea'}{event.mode === 'Híbrido' ? ' y en línea' : ''}</dd></div>
          <div><dt>Organiza</dt><dd><Users size={15} /> {event.organizer}</dd></div>
          <div><dt>Cupo</dt><dd><TicketCheck size={15} /> {event.attendeeCount}{event.capacity ? ` de ${event.capacity}` : ' sin límite'}</dd></div>
        </dl>
        <div className="event-modal-actions">
          <button className="button-dark" type="button" disabled={busy || (!isRegistered && (full || ended))} onClick={requestRegistration}>{isRegistered ? (confirmCancel ? 'Sí, cancelar asistencia' : 'Cancelar asistencia') : ended ? 'Ya terminó' : full ? 'Cupo lleno' : 'Quiero ir'}</button>
          <button className={isFavorite ? 'outline-button fav-on' : 'outline-button'} type="button" aria-pressed={isFavorite} onClick={onFavorite}><Heart size={15} fill={isFavorite ? 'currentColor' : 'none'} /> {isFavorite ? 'Guardado' : 'Guardar'}</button>
          <button className="outline-button" type="button" onClick={downloadCalendar}><CalendarDays size={15} /> Archivo ICS</button>
        </div>
        {event.hasMeetingLink && canSeeMeeting && event.meetingUrl && (
          <p className="meeting-link-box"><span>Enlace para quien está inscrito</span><a href={event.meetingUrl} target="_blank" rel="noreferrer">Abrir reunión <ArrowUpRight size={14} /></a></p>
        )}
        {event.hasMeetingLink && !canSeeMeeting && <p className="meeting-link-box">El enlace permanece oculto hasta que confirmas tu asistencia.</p>}
      </div>
    </ModalFrame>
  )
}

export default App
