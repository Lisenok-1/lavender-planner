-- Supabase SQL Editor: выполнить весь файл.
create table if not exists public.planner_tasks (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null, date date not null, time time, subject text,
 priority text not null default 'Обычный', note text not null default '',
 reminder boolean not null default false, done boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists public.planner_subjects (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null, created_at timestamptz not null default now(),
 unique(user_id,name)
);
create table if not exists public.planner_sessions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 minutes integer not null check(minutes>0), study_date date not null default current_date,
 task_id uuid, created_at timestamptz not null default now()
);
alter table public.planner_tasks enable row level security;
alter table public.planner_subjects enable row level security;
alter table public.planner_sessions enable row level security;
create policy "own tasks" on public.planner_tasks for all to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy "own subjects" on public.planner_subjects for all to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy "own sessions" on public.planner_sessions for all to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);
-- Включить Realtime для обновления между устройствами:
alter publication supabase_realtime add table public.planner_tasks;
alter publication supabase_realtime add table public.planner_subjects;
alter publication supabase_realtime add table public.planner_sessions;

-- Независимые события экрана «Календарь», не смешиваются с задачами.
create table if not exists public.planner_calendar_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null, date date not null, time time, note text not null default '',
 created_at timestamptz not null default now()
);
alter table public.planner_calendar_events enable row level security;
drop policy if exists "own calendar events" on public.planner_calendar_events;
create policy "own calendar events" on public.planner_calendar_events for all to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);
alter publication supabase_realtime add table public.planner_calendar_events;

-- Выполнить один раз в Supabase SQL Editor для включения подзадач.
alter table public.planner_tasks add column if not exists subtasks jsonb not null default '[]'::jsonb;


-- Повторно применяемые права для календарных событий.
-- Если таблицы нет, этот блок создаст её; затем включит доступ для вошедшего пользователя.
create table if not exists public.planner_calendar_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 date date not null,
 time time,
 note text not null default '',
 created_at timestamptz not null default now()
);
alter table public.planner_calendar_events enable row level security;
drop policy if exists "own calendar events" on public.planner_calendar_events;
create policy "own calendar events" on public.planner_calendar_events
 for all to authenticated
 using (auth.uid() = user_id)
 with check (auth.uid() = user_id);
grant select, insert, update, delete on public.planner_calendar_events to authenticated;
do $$
begin
 if not exists (
   select 1 from pg_publication_tables
   where pubname = 'supabase_realtime'
     and schemaname = 'public'
     and tablename = 'planner_calendar_events'
 ) then
   alter publication supabase_realtime add table public.planner_calendar_events;
 end if;
end $$;
notify pgrst, 'reload schema';
