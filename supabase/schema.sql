begin;

create table public.board_members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100)
);

create table public.board_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now()
);
create unique index board_projects_unique_name on public.board_projects (lower(btrim(name)));

create table public.board_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.board_projects(id) on delete cascade,
  assignee_id uuid references public.board_members(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  notes text not null default '' check (char_length(notes) <= 2000),
  due_date date,
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create index board_tasks_project on public.board_tasks (project_id);
create index board_tasks_assignee on public.board_tasks (assignee_id);

create function public.board_access() returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from public.board_members where id = (select auth.uid()));
$$;

create function public.board_task_version() returns trigger language plpgsql
set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
create trigger board_task_version before update on public.board_tasks
for each row execute function public.board_task_version();

alter table public.board_members enable row level security;
alter table public.board_projects enable row level security;
alter table public.board_tasks enable row level security;

revoke all on public.board_members, public.board_projects, public.board_tasks from public, anon, authenticated;
revoke all on function public.board_access(), public.board_task_version() from public, anon, authenticated;
grant execute on function public.board_access() to authenticated;
grant select on public.board_members, public.board_projects, public.board_tasks to authenticated;
grant insert (name) on public.board_projects to authenticated;
grant insert (project_id, assignee_id, title, notes, due_date, status),
      update (project_id, assignee_id, title, notes, due_date, status)
      on public.board_tasks to authenticated;

create policy board_members_read on public.board_members for select to authenticated
using ((select public.board_access()));
create policy board_projects_read on public.board_projects for select to authenticated
using ((select public.board_access()));
create policy board_projects_create on public.board_projects for insert to authenticated
with check ((select public.board_access()));
create policy board_tasks_read on public.board_tasks for select to authenticated
using ((select public.board_access()));
create policy board_tasks_create on public.board_tasks for insert to authenticated
with check ((select public.board_access()));
create policy board_tasks_update on public.board_tasks for update to authenticated
using ((select public.board_access())) with check ((select public.board_access()));

commit;
