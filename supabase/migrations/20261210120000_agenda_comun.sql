-- Agenda Común: esquema mínimo, validación y RLS.
-- Ejecutar en el SQL Editor del proyecto o con la CLI de Supabase.
-- No inserta personas ni enlaces reales: los eventos de muestra viven en la app
-- hasta que exista una cuenta autenticada.

create extension if not exists pgcrypto;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null,
  mode text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  organizer text not null,
  organizer_id uuid not null references auth.users (id) on delete cascade,
  location text,
  meeting_url text,
  capacity integer,
  status text not null default 'published',
  accent text not null default 'mint',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  has_meeting_link boolean generated always as (
    meeting_url is not null and length(btrim(meeting_url)) > 0
  ) stored,
  constraint community_events_category_check check (
    category in ('Comunidad', 'Taller', 'Reunión', 'Cultura', 'Aprendizaje')
  ),
  constraint community_events_mode_check check (mode in ('Presencial', 'Virtual', 'Híbrido')),
  constraint community_events_status_check check (status in ('published', 'cancelled')),
  constraint community_events_accent_check check (accent in ('mint', 'lavender', 'amber', 'blue')),
  constraint community_events_capacity_check check (capacity is null or (capacity between 1 and 100000)),
  constraint community_events_time_order_check check (ends_at > starts_at)
);

create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.community_events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint event_registrations_unique unique (event_id, user_id)
);

create index if not exists community_events_starts_at_idx on public.community_events (starts_at);
create index if not exists community_events_status_idx on public.community_events (status, starts_at);
create index if not exists event_registrations_event_idx on public.event_registrations (event_id);
create index if not exists event_registrations_user_idx on public.event_registrations (user_id);

drop trigger if exists community_events_touch on public.community_events;
create trigger community_events_touch
before update on public.community_events
for each row execute function public.touch_updated_at();

create or replace function public.validate_community_event()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if char_length(btrim(new.title)) < 3 or char_length(btrim(new.title)) > 90
     or new.title ~ '[[:cntrl:]]' or new.title ~* '^https?://' then
    raise exception 'El nombre del evento no es válido.';
  end if;

  if char_length(btrim(new.description)) < 10 or char_length(btrim(new.description)) > 500 then
    raise exception 'La descripción debe tener entre 10 y 500 caracteres.';
  end if;

  if char_length(btrim(new.organizer)) < 2 or char_length(btrim(new.organizer)) > 60
     or new.organizer !~ '[[:alpha:]]' then
    raise exception 'Indica el nombre de quien organiza.';
  end if;

  if new.starts_at <= now() then
    raise exception 'El inicio tiene que ser posterior a este momento.';
  end if;

  if new.ends_at > new.starts_at + interval '7 days' then
    raise exception 'Un evento de la agenda no puede durar más de 7 días.';
  end if;

  if new.starts_at > now() + interval '18 months' then
    raise exception 'La fecha de inicio queda demasiado lejos.';
  end if;

  if new.mode in ('Presencial', 'Híbrido')
     and (new.location is null or char_length(btrim(new.location)) < 3 or char_length(new.location) > 120) then
    raise exception 'Añade un lugar reconocible.';
  end if;

  if new.mode in ('Virtual', 'Híbrido') then
    if new.meeting_url is null
       or new.meeting_url !~ '^https://'
       or new.meeting_url ~ '\s'
       or new.meeting_url ~ '://[^/]*@'
       or new.meeting_url ~* '^https://(localhost|127\.0\.0\.1|0\.0\.0\.0)'
       or char_length(new.meeting_url) > 300 then
      raise exception 'El enlace de la reunión tiene que ser https y público.';
    end if;
    if new.meeting_url ~ '^https://[^/?#]+/?$' then
      raise exception 'Incluye la sala o el código de la reunión.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists community_events_validate on public.community_events;
create trigger community_events_validate
before insert or update on public.community_events
for each row execute function public.validate_community_event();

create or replace function public.enforce_event_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_capacity integer;
  taken integer;
  event_status text;
  event_end timestamptz;
begin
  select capacity, status, ends_at
    into event_capacity, event_status, event_end
  from public.community_events
  where id = new.event_id
  for update;

  if event_status is distinct from 'published' or event_end <= now() then
    raise exception 'Ese evento ya no admite inscripciones.';
  end if;

  if event_capacity is null then
    return new;
  end if;

  select count(*) into taken
  from public.event_registrations
  where event_id = new.event_id;

  if taken >= event_capacity then
    raise exception 'El cupo de este evento ya está completo.';
  end if;

  return new;
end;
$$;

drop trigger if exists event_registrations_capacity on public.event_registrations;
create trigger event_registrations_capacity
before insert on public.event_registrations
for each row execute function public.enforce_event_capacity();

create or replace function public.attendee_count(target_event_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.event_registrations r where r.event_id = target_event_id;
$$;

create or replace function public.my_meeting_links()
returns table (event_id uuid, meeting_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.meeting_url
  from public.community_events e
  where e.status = 'published'
    and e.meeting_url is not null
    and (
      e.organizer_id = auth.uid()
      or exists (
        select 1
        from public.event_registrations r
        where r.event_id = e.id and r.user_id = auth.uid()
      )
    );
$$;

revoke all on function public.attendee_count(uuid) from public;
revoke all on function public.my_meeting_links() from public;
revoke all on function public.enforce_event_capacity() from public, anon, authenticated;
grant execute on function public.attendee_count(uuid) to anon, authenticated;
grant execute on function public.my_meeting_links() to authenticated;

create or replace view public.community_events_feed
with (security_invoker = true) as
select
  e.id,
  e.title,
  e.description,
  e.category,
  e.mode,
  e.starts_at,
  e.ends_at,
  e.organizer,
  e.organizer_id,
  e.location,
  e.capacity,
  e.status,
  e.accent,
  e.has_meeting_link,
  public.attendee_count(e.id) as attendee_count
from public.community_events e
where e.status = 'published';

grant select on public.community_events_feed to anon, authenticated;

revoke all on public.community_events from anon, authenticated;
grant select (
  id, title, description, category, mode, starts_at, ends_at, organizer, organizer_id,
  location, capacity, status, accent, has_meeting_link, created_at, updated_at
) on public.community_events to anon, authenticated;
grant insert (
  title, description, category, mode, starts_at, ends_at, organizer, organizer_id,
  location, meeting_url, capacity, status, accent
) on public.community_events to authenticated;
grant update (
  title, description, category, mode, starts_at, ends_at, organizer, location,
  meeting_url, capacity, status, accent
) on public.community_events to authenticated;

revoke all on public.event_registrations from anon, authenticated;
grant select (id, event_id, user_id, created_at) on public.event_registrations to authenticated;
grant insert (event_id, user_id) on public.event_registrations to authenticated;
grant delete on public.event_registrations to authenticated;

alter table public.community_events enable row level security;
alter table public.event_registrations enable row level security;

drop policy if exists events_select_published on public.community_events;
create policy events_select_published
on public.community_events
for select
to anon, authenticated
using (status = 'published' or organizer_id = auth.uid());

drop policy if exists events_insert_own on public.community_events;
create policy events_insert_own
on public.community_events
for insert
to authenticated
with check (organizer_id = auth.uid() and status = 'published');

drop policy if exists events_update_own on public.community_events;
create policy events_update_own
on public.community_events
for update
to authenticated
using (organizer_id = auth.uid())
with check (organizer_id = auth.uid());

drop policy if exists registrations_select_own on public.event_registrations;
create policy registrations_select_own
on public.event_registrations
for select
to authenticated
using (user_id = auth.uid());

drop policy if exists registrations_insert_own on public.event_registrations;
create policy registrations_insert_own
on public.event_registrations
for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.community_events e
    where e.id = event_id
      and e.status = 'published'
      and e.ends_at > now()
  )
);

drop policy if exists registrations_delete_own on public.event_registrations;
create policy registrations_delete_own
on public.event_registrations
for delete
to authenticated
using (user_id = auth.uid());

-- Comprobación prevista, sin datos reales:
-- anon lee community_events_feed y no puede leer meeting_url.
-- authenticated inserta un evento solo si organizer_id = auth.uid().
-- otra persona no actualiza ese evento.
-- cada persona inserta y borra únicamente su inscripción.
-- my_meeting_links devuelve el enlace solo al organizador o a quien está inscrito.
-- el cupo lleno rechaza otra inscripción.
