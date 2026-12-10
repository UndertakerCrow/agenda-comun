create extension if not exists pgcrypto;

create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 90),
  description text not null check (char_length(btrim(description)) between 10 and 500),
  category text not null check (category in ('Comunidad', 'Taller', 'Reunión', 'Cultura', 'Aprendizaje')),
  mode text not null check (mode in ('Presencial', 'Virtual', 'Híbrido')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  organizer text not null check (char_length(btrim(organizer)) between 2 and 60),
  organizer_id uuid not null references auth.users(id) on delete cascade,
  location text,
  meeting_url text,
  capacity integer check (capacity is null or capacity between 1 and 100000),
  attendee_count integer not null default 0 check (attendee_count >= 0),
  status text not null default 'published' check (status in ('published', 'cancelled')),
  accent text not null default 'mint' check (accent in ('mint', 'lavender', 'amber', 'blue')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_end_after_start check (ends_at > starts_at),
  constraint event_has_place check (mode not in ('Presencial', 'Híbrido') or nullif(btrim(location), '') is not null),
  constraint event_has_secure_meeting_link check (
    mode not in ('Virtual', 'Híbrido') or
    (meeting_url ~* '^https://[^[:space:]]+\.[^[:space:]]+$')
  )
);

create index if not exists community_events_start_idx on public.community_events (starts_at) where status = 'published';
create index if not exists community_events_category_idx on public.community_events (category, starts_at) where status = 'published';
create index if not exists community_events_organizer_idx on public.community_events (organizer_id, starts_at);

create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.community_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists event_registrations_event_idx on public.event_registrations (event_id);
create index if not exists event_registrations_user_idx on public.event_registrations (user_id, created_at desc);

alter table public.community_events enable row level security;
alter table public.event_registrations enable row level security;

create policy "Published events are visible to everyone"
  on public.community_events for select
  using (status = 'published');

create policy "Organizers can publish their own events"
  on public.community_events for insert to authenticated
  with check (auth.uid() = organizer_id);

create policy "Organizers can update their own events"
  on public.community_events for update to authenticated
  using (auth.uid() = organizer_id)
  with check (auth.uid() = organizer_id);

create policy "Organizers can remove their own events"
  on public.community_events for delete to authenticated
  using (auth.uid() = organizer_id);

create policy "People can view their own registrations"
  on public.event_registrations for select to authenticated
  using (auth.uid() = user_id);

create policy "People can cancel their own registrations"
  on public.event_registrations for delete to authenticated
  using (auth.uid() = user_id);

create or replace function public.adjust_event_attendance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.community_events
       set attendee_count = attendee_count + 1,
           updated_at = now()
     where id = new.event_id;
    return new;
  end if;
  update public.community_events
     set attendee_count = greatest(attendee_count - 1, 0),
         updated_at = now()
   where id = old.event_id;
  return old;
end;
$$;

drop trigger if exists event_registration_attendance on public.event_registrations;
create trigger event_registration_attendance
  after insert or delete on public.event_registrations
  for each row execute function public.adjust_event_attendance();

create or replace function public.register_for_event(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_event public.community_events%rowtype;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Debes iniciar sesión para reservar un lugar.' using errcode = '28000';
  end if;

  select * into selected_event
    from public.community_events
   where id = target_event_id and status = 'published'
   for update;

  if not found then
    raise exception 'El evento ya no está disponible.' using errcode = 'P0002';
  end if;
  if selected_event.capacity is not null and selected_event.attendee_count >= selected_event.capacity then
    raise exception 'Este evento ya completó su cupo.' using errcode = '23514';
  end if;

  insert into public.event_registrations (event_id, user_id)
  values (target_event_id, current_user_id)
  on conflict (event_id, user_id) do nothing;
end;
$$;

revoke all on function public.register_for_event(uuid) from public;
grant execute on function public.register_for_event(uuid) to authenticated;
revoke all on function public.adjust_event_attendance() from public, anon, authenticated;

grant select on public.community_events to anon, authenticated;
grant insert, update, delete on public.community_events to authenticated;
grant select, insert, delete on public.event_registrations to authenticated;
