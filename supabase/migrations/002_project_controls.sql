begin;

alter table public.board_projects
  add column target_date date,
  add column description text not null default '' check (char_length(description) <= 500);

alter table public.board_tasks drop constraint board_tasks_status_check;
alter table public.board_tasks
  add constraint board_tasks_status_check check (status in ('todo','in_progress','blocked','done')),
  add column priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  add column archived boolean not null default false;

grant insert (target_date, description), update (name, target_date, description)
  on public.board_projects to authenticated;
grant insert (priority), update (priority, archived) on public.board_tasks to authenticated;

create policy board_projects_update on public.board_projects for update to authenticated
using ((select public.board_access())) with check ((select public.board_access()));

create table public.board_activity (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.board_projects(id) on delete cascade,
  task_id uuid not null references public.board_tasks(id) on delete cascade,
  task_title text not null,
  actor_name text,
  kind text not null check (kind in ('created','updated','moved','archived','restored')),
  previous_status text,
  current_status text not null,
  created_at timestamptz not null default now()
);

create index board_activity_project on public.board_activity (project_id, id desc);
alter table public.board_activity enable row level security;
revoke all on public.board_activity from public, anon, authenticated;
grant select on public.board_activity to authenticated;
create policy board_activity_read on public.board_activity for select to authenticated
using ((select public.board_access()));

create function public.board_record_activity() returns trigger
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
      when (new.title, new.notes, new.assignee_id, new.due_date, new.priority, new.project_id)
        is distinct from (old.title, old.notes, old.assignee_id, old.due_date, old.priority, old.project_id)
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
revoke all on function public.board_record_activity() from public, anon, authenticated;
create trigger board_record_activity after insert or update on public.board_tasks
for each row execute function public.board_record_activity();

commit;
