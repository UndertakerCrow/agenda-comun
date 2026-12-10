import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDownUp, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Compass, Heart, LogIn, LogOut, MapPin, Menu, Plus, Search, Sparkles, TicketCheck, Users, X } from 'lucide-react'
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { cancelRegistration, createEvent, demoEvents, getEvents, getLocalRegistrations, registerForEvent } from './lib/events'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import type { CommunityEvent, EventCategory, EventMode, NewEventInput } from './types'

type Tab = 'agenda' | 'eventos' | 'favoritos'
type Toast = { text: string; kind: 'success' | 'error' } | null
const categories: Array<'Todo' | EventCategory> = ['Todo', 'Comunidad', 'Taller', 'Reunión', 'Cultura', 'Aprendizaje']
const weekdays = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM']

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const dateLabel = (value: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', ...options }).format(new Date(value))
const timeLabel = (value: string) => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(value)).replace('.', '')
const monthLabel = (date: Date) => new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(date)
const sameDay = (a: string, b: Date) => dayKey(new Date(a)) === dayKey(b)

function App() {
  const [events, setEvents] = useState<CommunityEvent[]>(demoEvents)
  const [loading, setLoading] = useState(true)
  const [month, setMonth] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState(() => new Date())
  const [tab, setTab] = useState<Tab>('agenda')
  const [category, setCategory] = useState<'Todo' | EventCategory>('Todo')
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('agenda-comun-favorites-v1') ?? '[]') as string[] } catch { return [] }
  })
  const [registrations, setRegistrations] = useState<string[]>(getLocalRegistrations)
  const [selectedEvent, setSelectedEvent] = useState<CommunityEvent | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [toast, setToast] = useState<Toast>(null)
  const [user, setUser] = useState<User | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  useEffect(() => {
    let alive = true
    getEvents().then((data) => { if (alive && data.length) setEvents(data) }).catch((error: Error) => {
      if (alive) notify(`No pudimos cargar Supabase: ${error.message}. Mostramos la agenda de demostración.`, 'error')
    }).finally(() => { if (alive) setLoading(false) })
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => { if (alive) setUser(data.session?.user ?? null) })
      const { data: listener } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
        if (alive) setUser(session?.user ?? null)
      })
      return () => { alive = false; listener.subscription.unsubscribe() }
    }
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  function notify(text: string, kind: 'success' | 'error' = 'success') { setToast({ text, kind }) }

  const visibleEvents = useMemo(() => {
    return events.filter((event) => {
      if (event.status !== 'published') return false
      if (tab === 'favoritos' && !favorites.includes(event.id)) return false
      if (category !== 'Todo' && event.category !== category) return false
      const text = `${event.title} ${event.description} ${event.organizer} ${event.category}`.toLocaleLowerCase('es')
      return text.includes(query.toLocaleLowerCase('es'))
    }).sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
  }, [events, tab, favorites, category, query])

  const selectedDayEvents = visibleEvents.filter((event) => sameDay(event.startsAt, selectedDay))
  const upcoming = visibleEvents.filter((event) => new Date(event.startsAt).getTime() >= startOfToday().getTime()).slice(0, 4)
  const days = useMemo(() => monthGrid(month), [month])
  const daysWithEvents = new Set(visibleEvents.map((event) => dayKey(new Date(event.startsAt))))
  const monthCount = events.filter((event) => {
    const date = new Date(event.startsAt)
    return date.getMonth() === month.getMonth() && date.getFullYear() === month.getFullYear() && event.status === 'published'
  }).length

  function toggleFavorite(eventId: string) {
    const next = favorites.includes(eventId) ? favorites.filter((id) => id !== eventId) : [...favorites, eventId]
    setFavorites(next)
    localStorage.setItem('agenda-comun-favorites-v1', JSON.stringify(next))
    notify(next.includes(eventId) ? 'Guardado en tus favoritos.' : 'Quitado de tus favoritos.')
  }

  async function toggleRegistration(event: CommunityEvent) {
    try {
      if (registrations.includes(event.id)) {
        await cancelRegistration(event.id, user?.id)
        setRegistrations((items) => items.filter((id) => id !== event.id))
        notify('Cancelamos tu asistencia.')
      } else {
        await registerForEvent(event.id, user?.id)
        setRegistrations((items) => [...items, event.id])
        notify('Tu lugar está confirmado. ¡Nos vemos pronto!')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo actualizar tu asistencia.'
      if (message.includes('Inicia sesión')) setAuthOpen(true)
      else notify(message, 'error')
    }
  }

  async function handleCreate(input: NewEventInput) {
    try {
      const created = await createEvent(input, user?.id)
      setEvents((items) => [...items, created].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)))
      setCreateOpen(false)
      setCategory('Todo')
      setTab('eventos')
      setSelectedEvent(created)
      notify(isSupabaseConfigured ? 'Evento publicado en la agenda.' : 'Evento guardado en este dispositivo. Conecta Supabase para compartirlo.')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo crear el evento.'
      if (message.includes('Inicia sesión')) { setCreateOpen(false); setAuthOpen(true) }
      else notify(message, 'error')
    }
  }

  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) notify('No pudimos cerrar la sesión.', 'error')
    else notify('Sesión cerrada.')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" aria-label="Agenda Común, inicio">
          <span className="brand-mark"><CalendarDays size={19} strokeWidth={1.8} /></span>
          <span className="brand-copy"><strong>agenda<span>común</span></strong><small>UN LUGAR PARA ENCONTRARNOS</small></span>
        </a>
        <button className="mobile-menu icon-button" aria-label="Abrir menú" onClick={() => setMobileNavOpen(!mobileNavOpen)}><Menu size={20} /></button>
        <nav className={`main-nav ${mobileNavOpen ? 'is-open' : ''}`} aria-label="Navegación principal">
          <button className={tab === 'agenda' ? 'nav-link active' : 'nav-link'} onClick={() => { setTab('agenda'); setMobileNavOpen(false) }}>Agenda <span className="nav-dot" /></button>
          <button className={tab === 'eventos' ? 'nav-link active' : 'nav-link'} onClick={() => { setTab('eventos'); setMobileNavOpen(false) }}>Explorar eventos</button>
          <button className={tab === 'favoritos' ? 'nav-link active' : 'nav-link'} onClick={() => { setTab('favoritos'); setMobileNavOpen(false) }}>Mis guardados <span className="saved-count">{favorites.length.toString().padStart(2, '0')}</span></button>
        </nav>
        <div className="top-actions">
          {user ? <button className="account-button" onClick={signOut} title="Cerrar sesión"><span className="avatar">{(user.email?.[0] ?? 'U').toUpperCase()}</span><span className="account-name">{user.email?.split('@')[0]}</span><LogOut size={15} /></button> : <button className="login-button" onClick={() => setAuthOpen(true)}><LogIn size={15} /> Ingresar</button>}
          <button className="publish-button" onClick={() => setCreateOpen(true)}><Plus size={16} strokeWidth={2.4} /> Publicar evento</button>
        </div>
      </header>

      <main id="inicio">
        <section className="hero-grid">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-square" /> AGENDA COMUNITARIA <span className="eyebrow-rule" /> <span className="eyebrow-index">N.º 001 / BOGOTÁ</span></div>
            <h1>El tiempo<br />se vive <em>en común.</em></h1>
            <p className="hero-lede">Un punto de encuentro para todo lo que hacemos juntos. Descubre, organiza y comparte los planes de tu comunidad.</p>
            <div className="hero-actions"><button className="button-dark" onClick={() => { setTab('eventos'); document.getElementById('agenda-content')?.scrollIntoView({ behavior: 'smooth' }) }}>Explorar agenda <ArrowRight size={16} /></button><span className="hero-note"><span className="status-pulse" /> {events.length} encuentros por descubrir</span></div>
          </div>
          <div className="hero-art" aria-label="Gráfico de calendario y encuentro comunitario">
            <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
            <div className="art-cross cross-a" /><div className="art-cross cross-b" />
            <div className="art-coordinate coord-top">4°39' N / 74°03' W</div>
            <div className="art-date-block"><span className="art-day">{new Intl.DateTimeFormat('es-CO', { day: '2-digit' }).format(new Date())}</span><span className="art-month">{new Intl.DateTimeFormat('es-CO', { month: 'short' }).format(new Date()).toUpperCase()}<br />{new Date().getFullYear()}</span></div>
            <div className="art-asterisk">✳</div><div className="art-caption"><span>TIEMPO COMPARTIDO</span><strong>Mejor cuando<br />coincidimos.</strong></div>
            <div className="art-serial">AC / CALENDAR SYSTEM / 01</div>
          </div>
        </section>

        <section className="agenda-section" id="agenda-content">
          <div className="section-heading">
            <div><div className="eyebrow section-eyebrow"><span className="eyebrow-square" /> {tab === 'favoritos' ? 'TU COLECCIÓN' : tab === 'eventos' ? 'DESCUBRIR' : 'EL PULSO DE LA COMUNIDAD'}</div><h2>{tab === 'favoritos' ? 'Tus guardados.' : tab === 'eventos' ? 'Todos los encuentros.' : 'Una agenda, mil maneras de coincidir.'}</h2></div>
            <div className="section-meta"><span className="meta-number">{String(visibleEvents.length).padStart(2, '0')}</span><span>EVENTOS<br />DISPONIBLES</span></div>
          </div>
          <div className="toolbar">
            <div className="search-field"><Search size={17} /><input aria-label="Buscar eventos" placeholder="Busca por nombre, lugar o comunidad" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></div>
            <div className="filter-scroller" aria-label="Filtrar por categoría">{categories.map((item) => <button key={item} className={`filter-chip ${category === item ? 'selected' : ''}`} onClick={() => setCategory(item)}>{item}</button>)}</div>
            <button className="sort-button" onClick={() => setEvents((items) => [...items].reverse())}><ArrowDownUp size={15} /> <span>Ordenar</span></button>
          </div>

          {tab === 'agenda' && <div className="content-grid">
            <section className="calendar-panel" aria-label="Calendario mensual">
              <div className="calendar-head"><div><span className="panel-kicker">VISTA MENSUAL</span><h3>{monthLabel(month)}</h3></div><div className="calendar-controls"><button className="icon-button subtle" aria-label="Mes anterior" onClick={() => setMonth((date) => new Date(date.getFullYear(), date.getMonth() - 1, 1))}><ChevronLeft size={18} /></button><button className="today-button" onClick={() => { setMonth(new Date()); setSelectedDay(new Date()) }}>Hoy</button><button className="icon-button subtle" aria-label="Mes siguiente" onClick={() => setMonth((date) => new Date(date.getFullYear(), date.getMonth() + 1, 1))}><ChevronRight size={18} /></button></div></div>
              <div className="calendar-grid weekday-row">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
              <div className="calendar-grid date-grid">{days.map((date, index) => {
                const isCurrentMonth = date.getMonth() === month.getMonth()
                const isSelected = dayKey(date) === dayKey(selectedDay)
                const isToday = dayKey(date) === dayKey(new Date())
                const hasEvents = daysWithEvents.has(dayKey(date))
                return <button key={`${dayKey(date)}-${index}`} className={`date-cell ${isCurrentMonth ? '' : 'outside'} ${isSelected ? 'chosen' : ''} ${isToday ? 'today' : ''}`} aria-label={`${dateLabel(date.toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}${hasEvents ? ', tiene eventos' : ''}`} aria-pressed={isSelected} onClick={() => setSelectedDay(date)}><span>{date.getDate()}</span>{hasEvents && <i />}</button>
              })}</div>
              <div className="calendar-foot"><span className="calendar-legend"><i /> Día con actividad</span><span>{monthCount} eventos este mes</span></div>
            </section>

            <section className="day-agenda" aria-live="polite">
              <div className="day-heading"><div><span className="panel-kicker">{dateLabel(selectedDay.toISOString(), { weekday: 'long' }).toUpperCase()}</span><h3>{dateLabel(selectedDay.toISOString(), { day: 'numeric', month: 'long' })}</h3></div><button className="icon-button subtle" aria-label="Ver siguiente día con evento" onClick={() => { const next = visibleEvents.find((event) => new Date(event.startsAt) > selectedDay); if (next) setSelectedDay(new Date(next.startsAt)) }}><ArrowRight size={17} /></button></div>
              {selectedDayEvents.length ? <div className="day-event-list">{selectedDayEvents.map((event) => <EventCard key={event.id} event={event} favorites={favorites} registrations={registrations} onFavorite={toggleFavorite} onRegister={toggleRegistration} onOpen={setSelectedEvent} compact />)}</div> : <div className="empty-day"><div className="empty-glyph"><CalendarDays size={21} /></div><strong>Este día aún está libre.</strong><span>¿Te gustaría proponer algo?</span><button onClick={() => setCreateOpen(true)}>Crear un evento <ArrowUpRight size={14} /></button></div>}
              <div className="community-note"><Sparkles size={15} /><span>Los mejores planes empiezan con una invitación.</span></div>
            </section>
          </div>}

          <section className="upcoming-section">
            <div className="subsection-heading"><div><span className="panel-kicker">PRÓXIMAS FECHAS</span><h3>{tab === 'favoritos' ? 'Tu lista personal' : 'Hay algo para cada día.'}</h3></div><button className="text-link" onClick={() => setTab('eventos')}>Ver todos <ArrowRight size={15} /></button></div>
            {loading ? <div className="loading-row">Cargando la agenda <span className="loading-dots">···</span></div> : visibleEvents.length ? <div className="event-grid">{(tab === 'agenda' ? upcoming : visibleEvents).map((event) => <EventCard key={event.id} event={event} favorites={favorites} registrations={registrations} onFavorite={toggleFavorite} onRegister={toggleRegistration} onOpen={setSelectedEvent} />)}</div> : <div className="empty-list"><Compass size={23} /><strong>{tab === 'favoritos' ? 'Todavía no guardaste eventos.' : 'No encontramos eventos.'}</strong><span>{tab === 'favoritos' ? 'Toca el corazón de un evento para encontrarlo aquí.' : 'Prueba otro filtro o busca algo diferente.'}</span></div>}
          </section>
        </section>
      </main>

      <footer className="site-footer"><div className="footer-brand"><span className="footer-mark">A<span>+</span></span><span><strong>agenda común</strong><small>HACEMOS LUGAR PARA ENCONTRARNOS.</small></span></div><div className="footer-center"><span>UN PROYECTO HECHO EN COMUNIDAD</span><span className="footer-line" /><span>BOGOTÁ · COL</span></div><div className="footer-right">© {new Date().getFullYear()} <span>HECHO PARA COINCIDIR</span></div></footer>

      {createOpen && <CreateEventModal onClose={() => setCreateOpen(false)} onSubmit={handleCreate} />}
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} notify={notify} />}
      {selectedEvent && <EventModal event={selectedEvent} isFavorite={favorites.includes(selectedEvent.id)} isRegistered={registrations.includes(selectedEvent.id)} onClose={() => setSelectedEvent(null)} onFavorite={() => toggleFavorite(selectedEvent.id)} onRegister={() => toggleRegistration(selectedEvent)} />}
      {toast && <div className={`toast ${toast.kind}`} role="status"><span className="toast-indicator">{toast.kind === 'success' ? <Check size={14} /> : <X size={14} />}</span>{toast.text}<button aria-label="Cerrar aviso" onClick={() => setToast(null)}><X size={15} /></button></div>}
    </div>
  )
}

function startOfToday() { const date = new Date(); date.setHours(0, 0, 0, 0); return date }
function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const startOffset = (first.getDay() + 6) % 7
  const start = new Date(first); start.setDate(first.getDate() - startOffset)
  return Array.from({ length: 42 }, (_, index) => { const day = new Date(start); day.setDate(start.getDate() + index); return day })
}

function EventCard({ event, favorites, registrations, onFavorite, onRegister, onOpen, compact = false }: { event: CommunityEvent; favorites: string[]; registrations: string[]; onFavorite: (id: string) => void; onRegister: (event: CommunityEvent) => void; onOpen: (event: CommunityEvent) => void; compact?: boolean }) {
  const registered = registrations.includes(event.id)
  return <article className={`event-card accent-${event.accent} ${compact ? 'compact' : ''}`}>
    <div className="event-date"><span>{new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit' }).format(new Date(event.startsAt))}</span><small>{new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', month: 'short' }).format(new Date(event.startsAt)).replace('.', '').toUpperCase()}</small></div>
    <div className="event-main"><div className="event-meta"><span className="category-label">{event.category}</span><span className={`mode-dot mode-${event.mode.toLowerCase()}`}>{event.mode}</span></div><button className="event-title-button" onClick={() => onOpen(event)}><h4>{event.title}</h4><ArrowUpRight size={15} /></button><p className="event-description">{event.description}</p><div className="event-info"><span><Clock3 size={13} /> {timeLabel(event.startsAt)}</span><span>{event.mode === 'Virtual' ? <Compass size={13} /> : <MapPin size={13} />} {event.mode === 'Virtual' ? 'En línea' : event.location}</span></div><div className="event-card-foot"><span className="attendee-count"><Users size={13} /> {event.attendeeCount + (registered ? 1 : 0)} {event.capacity ? `/ ${event.capacity}` : 'apuntados'}</span><button className={`rsvp-button ${registered ? 'registered' : ''}`} onClick={() => onRegister(event)}>{registered ? <><Check size={14} /> Apuntada</> : <><TicketCheck size={14} /> Me apunto</>}</button></div></div>
    <button className={`favorite-button ${favorites.includes(event.id) ? 'is-favorite' : ''}`} onClick={() => onFavorite(event.id)} aria-label={favorites.includes(event.id) ? 'Quitar de guardados' : 'Guardar en favoritos'} title={favorites.includes(event.id) ? 'Quitar de guardados' : 'Guardar evento'}><Heart size={17} fill={favorites.includes(event.id) ? 'currentColor' : 'none'} /></button>
  </article>
}

function ModalFrame({ children, onClose, wide = false }: { children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">{children}</section></div>
}

function CreateEventModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (event: NewEventInput) => Promise<void> }) {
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

  function validate() {
    const next: Record<string, string> = {}
    if (title.trim().length < 3 || title.trim().length > 90) next.title = 'Escribe un nombre entre 3 y 90 caracteres.'
    if (description.trim().length < 10 || description.trim().length > 500) next.description = 'La descripción debe tener entre 10 y 500 caracteres.'
    if (organizer.trim().length < 2 || organizer.trim().length > 60) next.organizer = 'Indica un organizador (2 a 60 caracteres).'
    if (!start || Number.isNaN(new Date(start).getTime()) || new Date(start) <= new Date()) next.start = 'Elige una fecha y hora futuras.'
    if (!end || Number.isNaN(new Date(end).getTime()) || (start && new Date(end) <= new Date(start))) next.end = 'El final debe ocurrir después del inicio.'
    if ((mode === 'Presencial' || mode === 'Híbrido') && location.trim().length < 3) next.location = 'Añade un lugar válido (al menos 3 caracteres).'
    if ((mode === 'Virtual' || mode === 'Híbrido') && !validMeetingUrl(meetingUrl)) next.meetingUrl = 'Añade un enlace seguro que empiece por https://.'
    if (capacity && (!/^\d+$/.test(capacity) || Number(capacity) < 1 || Number(capacity) > 100000)) next.capacity = 'Usa un cupo entre 1 y 100.000.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!validate()) return
    setBusy(true)
    await onSubmit({ title: title.trim(), description: description.trim(), category, mode, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), organizer: organizer.trim(), location: location.trim() || null, meetingUrl: meetingUrl.trim() || null, capacity: capacity ? Number(capacity) : null })
    setBusy(false)
  }

  const categoriesForSelect: EventCategory[] = ['Comunidad', 'Taller', 'Reunión', 'Cultura', 'Aprendizaje']
  return <ModalFrame onClose={onClose} wide><div className="modal-topline"><span className="panel-kicker">PUBLICACIÓN / NUEVO EVENTO</span><button className="icon-button subtle" aria-label="Cerrar" onClick={onClose}><X size={18} /></button></div><h2 className="modal-title">Hagamos un espacio.</h2><p className="modal-intro">Cuéntale a la comunidad qué estás preparando. Los campos con <b>*</b> son obligatorios.</p>
    <form className="event-form" onSubmit={submit} noValidate>
      <label className="form-field span-two"><span>Nombre del evento <b>*</b></span><input autoFocus maxLength={90} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Taller abierto de ideas" aria-invalid={!!errors.title} />{errors.title && <small className="field-error">{errors.title}</small>}</label>
      <label className="form-field span-two"><span>Descripción <b>*</b></span><textarea rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="¿Qué va a pasar y para quién es?" aria-invalid={!!errors.description} /><small className={errors.description ? 'field-error' : 'field-hint'}>{errors.description || `${description.length}/500`}</small></label>
      <label className="form-field"><span>Categoría</span><select value={category} onChange={(e) => setCategory(e.target.value as EventCategory)}>{categoriesForSelect.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="form-field"><span>Modalidad</span><select value={mode} onChange={(e) => setMode(e.target.value as EventMode)}>{(['Presencial', 'Virtual', 'Híbrido'] as EventMode[]).map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="form-field"><span>Fecha y hora de inicio <b>*</b></span><input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={!!errors.start} />{errors.start && <small className="field-error">{errors.start}</small>}</label>
      <label className="form-field"><span>Fecha y hora de cierre <b>*</b></span><input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={!!errors.end} />{errors.end && <small className="field-error">{errors.end}</small>}</label>
      <label className="form-field"><span>Organiza <b>*</b></span><input maxLength={60} value={organizer} onChange={(e) => setOrganizer(e.target.value)} placeholder="Comunidad o persona" aria-invalid={!!errors.organizer} />{errors.organizer && <small className="field-error">{errors.organizer}</small>}</label>
      <label className="form-field"><span>Cupo <small>(opcional)</small></span><input type="number" min="1" max="100000" value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="Sin límite" aria-invalid={!!errors.capacity} />{errors.capacity && <small className="field-error">{errors.capacity}</small>}</label>
      {(mode === 'Presencial' || mode === 'Híbrido') && <label className="form-field span-two"><span>Lugar <b>*</b></span><input maxLength={120} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Nombre del espacio y barrio" aria-invalid={!!errors.location} />{errors.location && <small className="field-error">{errors.location}</small>}</label>}
      {(mode === 'Virtual' || mode === 'Híbrido') && <label className="form-field span-two"><span>Enlace de reunión <b>*</b></span><input type="url" maxLength={300} value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} placeholder="https://meet.google.com/..." aria-invalid={!!errors.meetingUrl} />{errors.meetingUrl && <small className="field-error">{errors.meetingUrl}</small>}</label>}
      <div className="form-footer span-two"><span><span className="secure-dot" /> {isSupabaseConfigured ? 'La agenda compartida guardará tu evento.' : 'Modo de prueba: se guardará en este dispositivo.'}</span><button className="button-dark" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Publicar evento'} <ArrowRight size={15} /></button></div>
    </form>
  </ModalFrame>
}

function validMeetingUrl(value: string) {
  try { const url = new URL(value.trim()); return url.protocol === 'https:' && Boolean(url.hostname.includes('.')) } catch { return false }
}

function AuthModal({ onClose, notify }: { onClose: () => void; notify: (text: string, kind?: 'success' | 'error') => void }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Escribe un correo válido.'); return }
    if (!supabase) { setError('Configura Supabase para activar el ingreso.'); return }
    setBusy(true); setError('')
    const { error: authError } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } })
    setBusy(false)
    if (authError) { setError(authError.message); return }
    setSent(true); notify('Revisa tu correo para entrar a Agenda Común.')
  }
  return <ModalFrame onClose={onClose}><div className="modal-topline"><span className="panel-kicker">ACCESO A LA COMUNIDAD</span><button className="icon-button subtle" aria-label="Cerrar" onClick={onClose}><X size={18} /></button></div><div className="auth-symbol"><LogIn size={22} /></div><h2 className="modal-title">Qué bueno verte.</h2><p className="modal-intro">{sent ? 'Te enviamos un enlace seguro. Ábrelo desde este dispositivo para continuar.' : 'Entra con un enlace seguro enviado a tu correo. Sin contraseñas que recordar.'}</p>{!sent && <form className="auth-form" onSubmit={submit} noValidate><label className="form-field"><span>Correo electrónico</span><input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@correo.com" aria-invalid={!!error} />{error && <small className="field-error">{error}</small>}</label><button className="button-dark full-button" disabled={busy}>{busy ? 'Enviando…' : 'Enviarme un enlace'} <ArrowRight size={15} /></button></form>}{sent && <button className="button-dark full-button" onClick={onClose}>Entendido <Check size={15} /></button>}</ModalFrame>
}

function EventModal({ event, isFavorite, isRegistered, onClose, onFavorite, onRegister }: { event: CommunityEvent; isFavorite: boolean; isRegistered: boolean; onClose: () => void; onFavorite: () => void; onRegister: () => void }) {
  const dateTime = `${dateLabel(event.startsAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${timeLabel(event.startsAt)}–${timeLabel(event.endsAt)}`
  function downloadCalendar() {
    const stamp = (date: string) => new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
    const escapeIcs = (value: string) => value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agenda Comun//ES', 'BEGIN:VEVENT', `UID:${event.id}@agendacomun`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(event.startsAt)}`, `DTEND:${stamp(event.endsAt)}`, `SUMMARY:${escapeIcs(event.title)}`, `DESCRIPTION:${escapeIcs(event.description)}`, `LOCATION:${escapeIcs(event.location ?? event.meetingUrl ?? 'En línea')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`; anchor.click(); URL.revokeObjectURL(url)
  }
  return <ModalFrame onClose={onClose} wide><div className={`event-modal-cover accent-${event.accent}`}><span className="panel-kicker">{event.category.toUpperCase()} / {event.mode.toUpperCase()}</span><button className="icon-button subtle" aria-label="Cerrar" onClick={onClose}><X size={18} /></button><div className="cover-stamp">AC<br /><b>+</b></div><h2>{event.title}</h2><span className="cover-date">{dateLabel(event.startsAt, { day: '2-digit', month: 'long' }).toUpperCase()} / {timeLabel(event.startsAt)}</span></div><div className="event-modal-body"><p className="event-modal-description">{event.description}</p><div className="event-detail-grid"><div><span className="detail-kicker">CUÁNDO</span><p><Clock3 size={15} /> {dateTime}</p></div><div><span className="detail-kicker">DÓNDE</span><p>{event.mode === 'Virtual' ? <Compass size={15} /> : <MapPin size={15} />}{event.mode === 'Virtual' ? 'En línea' : event.location}{event.mode === 'Híbrido' && ' + virtual'}</p></div><div><span className="detail-kicker">ORGANIZA</span><p><Users size={15} /> {event.organizer}</p></div><div><span className="detail-kicker">LUGARES</span><p><TicketCheck size={15} /> {event.attendeeCount}{event.capacity ? ` de ${event.capacity}` : ' personas'}</p></div></div><div className="event-modal-actions"><button className={`button-dark ${isRegistered ? 'button-confirmed' : ''}`} onClick={onRegister}>{isRegistered ? <><Check size={16} /> Asistencia confirmada</> : <>Quiero ir <ArrowRight size={15} /></>}</button><button className={`outline-button ${isFavorite ? 'fav-on' : ''}`} onClick={onFavorite}><Heart size={16} fill={isFavorite ? 'currentColor' : 'none'} /> {isFavorite ? 'Guardado' : 'Guardar'}</button><button className="outline-button" onClick={downloadCalendar}><CalendarDays size={16} /> Añadir al calendario</button></div>{event.meetingUrl && <div className="meeting-link-box"><div><span className="secure-dot" /><span>ENLACE DE REUNIÓN</span></div><a href={event.meetingUrl} target="_blank" rel="noreferrer">Abrir reunión <ArrowUpRight size={14} /></a></div>}</div></ModalFrame>
}

export default App
