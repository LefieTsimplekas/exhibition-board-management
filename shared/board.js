export const stages = [
  { id: 'todo', name: 'To do' },
  { id: 'in_progress', name: 'In progress' },
  { id: 'blocked', name: 'Blocked' },
  { id: 'done', name: 'Done' },
];

export const priorities = [
  { id: 'low', name: 'Low' },
  { id: 'normal', name: 'Normal' },
  { id: 'high', name: 'High' },
  { id: 'urgent', name: 'Urgent' },
];

export class BoardError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validDate(value) {
  if (!value) return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function check(result) {
  if (result.error?.code === '23505') throw new BoardError('That project name already exists.', 409);
  if (result.error?.code === '42501') throw new BoardError('Your account does not have board access.', 403);
  if (result.error) throw new BoardError('Could not save or load board data. Please try again.', 502);
  return result.data;
}

async function readAll(query) {
  const size = 500;
  const rows = [];
  for (let start = 0; ; start += size) {
    const page = check(await query().range(start, start + size - 1));
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

export function projectFields(value) {
  const name = text(value?.name);
  const description = text(value?.description);
  const target_date = value?.target_date || null;
  if (!name || name.length > 100 || description.length > 500 || !validDate(target_date)) {
    throw new BoardError('Check the project name, description and target date.');
  }
  return { name, description, target_date };
}

export function taskFields(value) {
  const title = text(value?.title);
  const notes = text(value?.notes);
  const workstream = text(value?.workstream);
  const plan_window = text(value?.plan_window);
  const plan_month = value?.plan_month || null;
  const { project_id, assignee_id, due_date, status, priority = 'normal' } = value ?? {};
  if (!title || title.length > 140 || notes.length > 2000 ||
      workstream.length > 80 || plan_window.length > 100 ||
      (plan_month && (typeof plan_month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(plan_month))) ||
      typeof project_id !== 'string' || !project_id ||
      (assignee_id && typeof assignee_id !== 'string') || !validDate(due_date) ||
      !stages.some((stage) => stage.id === status) || !priorities.some((item) => item.id === priority)) {
    throw new BoardError('Check the task name, project, date, status and priority.');
  }
  return { title, notes, project_id, assignee_id: assignee_id || null,
    due_date: due_date || null, status, priority, workstream,
    plan_window, plan_month, is_milestone: value?.is_milestone === true };
}

export function createBoardStore(client) {
  return {
    async read() {
      if (!check(await client.rpc('board_access'))) {
        throw new BoardError('Your account has not been added to the team.', 403);
      }
      const [projects, members, tasks] = await Promise.all([
        readAll(() => client.from('board_projects').select('*').order('id')),
        readAll(() => client.from('board_members').select('id, name').order('id')),
        readAll(() => client.from('board_tasks').select('*').order('id')),
      ]);
      return {
        projects: projects.sort((a, b) => a.name.localeCompare(b.name)),
        members: members.sort((a, b) => a.name.localeCompare(b.name)),
        tasks,
      };
    },
    async readActivity(project) {
      if (!uuid.test(project)) throw new BoardError('Invalid project.');
      return check(await client.from('board_activity').select('*').eq('project_id', project)
        .order('id', { ascending: false }).limit(50));
    },
    async saveProject(value, id) {
      const fields = projectFields(value);
      const table = client.from('board_projects');
      if (!id) return check(await table.insert(fields).select().single());
      if (!uuid.test(id)) throw new BoardError('Invalid project.');
      const saved = check(await table.update(fields).eq('id', id).select().maybeSingle());
      if (!saved) throw new BoardError('The project is unavailable.', 404);
      return saved;
    },
    async saveTask(value, id) {
      const fields = taskFields(value);
      if (!uuid.test(fields.project_id) || (fields.assignee_id && !uuid.test(fields.assignee_id))) {
        throw new BoardError('Invalid project or assignee.');
      }
      const table = client.from('board_tasks');
      if (!id) return check(await table.insert(fields).select().single());
      if (!uuid.test(id) || !Number.isSafeInteger(value.version) || value.version < 1) {
        throw new BoardError('Invalid task version.');
      }
      if (typeof value.archived === 'boolean') fields.archived = value.archived;
      const task = check(await table.update(fields).eq('id', id).eq('version', value.version).select().maybeSingle());
      if (!task) throw new BoardError('Someone updated this task. Refresh the board and reopen it.', 409);
      return task;
    },
  };
}
