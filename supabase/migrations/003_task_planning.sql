begin;

alter table public.board_tasks
  add column workstream text not null default '' check (char_length(workstream) <= 80),
  add column plan_window text not null default '' check (char_length(plan_window) <= 100),
  add column plan_month text check (plan_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  add column is_milestone boolean not null default false;

grant insert (workstream, plan_window, plan_month, is_milestone),
      update (workstream, plan_window, plan_month, is_milestone)
      on public.board_tasks to authenticated;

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
        new.workstream, new.plan_window, new.plan_month, new.is_milestone)
        is distinct from (old.title, old.notes, old.assignee_id, old.due_date, old.priority, old.project_id,
        old.workstream, old.plan_window, old.plan_month, old.is_milestone)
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
