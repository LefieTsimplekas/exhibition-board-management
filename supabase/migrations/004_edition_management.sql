begin;

alter table public.board_projects add column target_area numeric(12,2)
  check (target_area >= 0 and target_area <= 1000000000);
grant insert (target_area), update (target_area) on public.board_projects to authenticated;

alter table public.board_tasks
  add column depends_on uuid,
  add constraint board_tasks_project_and_id_key unique (project_id, id),
  add constraint board_tasks_predecessor_fk foreign key (project_id, depends_on)
    references public.board_tasks(project_id, id) on delete set null (depends_on);

create index board_tasks_dependency on public.board_tasks(project_id, depends_on);
grant insert (depends_on), update (depends_on) on public.board_tasks to authenticated;

create function public.board_check_dependency() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.depends_on is null then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.project_id::text, 403));
  if exists (
    with recursive upstream(id) as (
      select new.depends_on
      union
      select task.depends_on from upstream
      join public.board_tasks task on task.id = upstream.id and task.project_id = new.project_id
      where task.depends_on is not null
    ) select 1 from upstream where id = new.id
  ) then
    raise exception using errcode = '23514', message = 'A task cannot depend on itself, directly or indirectly.';
  end if;
  return new;
end;
$$;
revoke all on function public.board_check_dependency() from public, anon, authenticated;
create trigger board_check_dependency before insert or update of depends_on, project_id
on public.board_tasks for each row execute function public.board_check_dependency();

create table public.board_records (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.board_projects(id) on delete cascade,
  task_id uuid,
  owner_id uuid references public.board_members(id) on delete set null,
  category text not null check (category in ('decision','risk','exhibitor','finance','marketing','programme','onsite','document','closeout')),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  notes text not null default '' check (char_length(notes) <= 2000),
  state text not null default 'open' check (state in ('open','in_progress','closed')),
  due_date date,
  reference_url text not null default '' check (char_length(reference_url) <= 2048 and (reference_url = '' or reference_url ~* '^https?://')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 4096),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  constraint board_records_task_fk foreign key (project_id, task_id) references public.board_tasks(project_id,id)
    on delete set null (task_id)
);
create index board_records_project on public.board_records(project_id);
create index board_records_task on public.board_records(project_id,task_id);
create index board_records_owner on public.board_records(owner_id);
create trigger board_record_version before update on public.board_records
for each row execute function public.board_task_version();

alter table public.board_records enable row level security;
revoke all on public.board_records from public, anon, authenticated;
grant select on public.board_records to authenticated;
grant insert (project_id, task_id, owner_id, category, title, notes, state, due_date, reference_url, details),
      update (task_id, owner_id, title, notes, state, due_date, reference_url, details)
      on public.board_records to authenticated;
create policy board_records_read on public.board_records for select to authenticated
using ((select public.board_access()));
create policy board_records_create on public.board_records for insert to authenticated
with check ((select public.board_access()));
create policy board_records_update on public.board_records for update to authenticated
using ((select public.board_access())) with check ((select public.board_access()));

create or replace function public.board_record_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  action text;
  previous text;
begin
  if TG_OP = 'INSERT' then
    action := 'created';
  else
    previous := old.status;
    case
      when new.archived and not old.archived then action := 'archived';
      when not new.archived and old.archived then action := 'restored';
      when new.status is distinct from old.status then action := 'moved';
      when (new.title, new.notes, new.assignee_id, new.due_date, new.priority, new.project_id,
        new.workstream, new.plan_window, new.plan_month, new.is_milestone, new.depends_on)
        is distinct from (old.title, old.notes, old.assignee_id, old.due_date, old.priority, old.project_id,
        old.workstream, old.plan_window, old.plan_month, old.is_milestone, old.depends_on)
        then action := 'updated';
      else return new;
    end case;
  end if;
  insert into public.board_activity (project_id, task_id, task_title, actor_name, kind, previous_status, current_status)
  values (new.project_id, new.id, new.title,
    (select name from public.board_members where id = (select auth.uid())), action, previous, new.status);
  return new;
end;
$$;

commit;
