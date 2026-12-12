import { httpsLink, recordCategories, recordStates } from './management.js';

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
  if (result.error?.code === '23514' && result.error.message?.includes('task cannot depend')) {
    throw new BoardError('This would create a circular dependency.', 409);
  }
  if (result.error?.code === '23503') throw new BoardError('A linked task, project or owner is no longer available.', 409);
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
  const fields = { name, description, target_date };
  if (Object.hasOwn(value, 'target_area')) {
    const area = value.target_area === '' || value.target_area == null ? null : Number(value.target_area);
    if (area !== null && (!Number.isFinite(area) || area < 0 || area > 1e9)) {
      throw new BoardError('Enter a valid floor-area target.');
    }
    fields.target_area = area;
  }
  return fields;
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

export function recordFields(value) {
  const title = text(value?.title);
  const notes = text(value?.notes);
  const reference = text(value?.reference_url);
  const reference_url = reference ? httpsLink(reference) : '';
  const { project_id, category, state, task_id, owner_id, due_date } = value ?? {};
  const definition = Object.hasOwn(recordCategories, category) ? recordCategories[category] : null;
  if (!definition || !title || title.length > 140 || notes.length > 2000 ||
      !recordStates.includes(state) || !validDate(due_date) ||
      (reference && !reference_url) || reference_url.length > 2048) {
    throw new BoardError('Check the title, status, date and link.');
  }
  const details = {};
  for (const [field, label, type] of definition.fields) {
    const input = value.details?.[field];
    if (input === '' || input == null) continue;
    if (type === 'number') {
      const number = Number(input);
      if (!Number.isFinite(number) || number < 0 || number > 1e9) throw new BoardError(`Check the value for ${label}.`);
      details[field] = number;
    } else {
      const value = text(input);
      if (value.length > 240) throw new BoardError(`Keep ${label} to 240 characters.`);
      if (value) details[field] = value;
    }
  }
  return { title, notes, reference_url, project_id, category, state, details,
    task_id: task_id || null, owner_id: owner_id || null, due_date: due_date || null };
}

async function readManagement(client) {
  const result = await client.from('board_records').select('*').order('id').range(0, 0);
  if (['PGRST205','42P01'].includes(result.error?.code)) return null;
  check(result);
  return readAll(() => client.from('board_records').select('*').order('id'));
}

export function createBoardStore(client) {
  return {
    async read() {
      if (!check(await client.rpc('board_access'))) {
        throw new BoardError('Your account has not been added to the team.', 403);
      }
      const [projects, members, tasks, records] = await Promise.all([
        readAll(() => client.from('board_projects').select('*').order('id')),
        readAll(() => client.from('board_members').select('id, name').order('id')),
        readAll(() => client.from('board_tasks').select('*').order('id')),
        readManagement(client),
      ]);
      return {
        projects: projects.sort((a, b) => a.name.localeCompare(b.name)),
        members: members.sort((a, b) => a.name.localeCompare(b.name)),
        tasks, records,
      };
    },
    async readActivity(project, from, until) {
      if (from || until) {
        const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
        if (!uuid.test(project) || !timestamp.test(from) || !timestamp.test(until) || from >= until) {
          throw new BoardError('Choose a valid reporting week.');
        }
        return readAll(() => client.from('board_activity').select('*').eq('project_id', project)
          .gte('created_at', from).lt('created_at', until).order('id', { ascending: false }));
      }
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
    async saveRecord(value, id) {
      const fields = recordFields(value);
      if (!uuid.test(fields.project_id) || (fields.task_id && !uuid.test(fields.task_id)) ||
          (fields.owner_id && !uuid.test(fields.owner_id))) {
        throw new BoardError('Choose a valid edition, task and owner.');
      }
      const table = client.from('board_records');
      if (!id) return check(await table.insert(fields).select().single());
      if (!uuid.test(id) || !Number.isSafeInteger(value.version) || value.version < 1) {
        throw new BoardError('Invalid record version.');
      }
      const { project_id, category, ...editable } = fields;
      const saved = check(await table.update(editable).eq('id', id).eq('project_id', project_id)
        .eq('category', category).eq('version', value.version).select().maybeSingle());
      if (!saved) throw new BoardError('This record changed. Refresh the board and reopen it.', 409);
      return saved;
    },
    async saveTask(value, id) {
      const fields = taskFields(value);
      if (!uuid.test(fields.project_id) || (fields.assignee_id && !uuid.test(fields.assignee_id))) {
        throw new BoardError('Invalid project or assignee.');
      }
      if (Object.hasOwn(value, 'depends_on')) {
        if (value.depends_on && !uuid.test(value.depends_on)) throw new BoardError('Invalid prerequisite task.');
        fields.depends_on = value.depends_on || null;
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
