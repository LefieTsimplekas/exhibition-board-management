import { createClient } from '@supabase/supabase-js';
import { BoardError, createBoardStore, projectFields, recordFields, taskFields } from '../shared/board.js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const api = import.meta.env.VITE_API_URL?.replace(/\/+$/, '');
export const auth = url && key?.startsWith('sb_publishable_') ? createClient(url, key) : null;

async function request(path, method = 'GET', body) {
  const { data } = await auth.auth.getSession();
  const response = await fetch(`${api}/api/${path}`, {
    method,
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new BoardError(result.error || 'The API request failed.', response.status);
  return result;
}

export const liveStore = auth && (api ? {
  read: () => request('board'),
  saveProject: (value, id) => request(id ? `projects/${id}` : 'projects', id ? 'PATCH' : 'POST', value),
  readActivity: (id, from, until) => request(`projects/${id}/activity` +
    (from && until ? `?${new URLSearchParams({ from, until })}` : '')),
  saveRecord: (value, id) => request(id ? `records/${id}` : 'records', id ? 'PATCH' : 'POST', value),
  saveTask: (value, id) => request(id ? `tasks/${id}` : 'tasks', id ? 'PATCH' : 'POST', value),
} : createBoardStore(auth));

const demoKey = 'exhibition-board.demo.v1';
const demoProjects = [
  { id: 'fgenergy', name: 'FGEnergy 2027', target_date: '2027-03-05', description: 'Exhibitor sales, marketing, venue operations and B2B meetings.' },
  { id: 'akademia', name: 'AKADEMIA' },
  { id: 'kosmima', name: 'KOSMIMA' },
];
const demoMembers = [
  { id: 'sales', name: 'Sales' },
  { id: 'marketing', name: 'Marketing' },
  { id: 'operations', name: 'Operations' },
  { id: 'buyers', name: 'B2B team' },
];

function sampleTask(id, title, notes, assignee_id, due_date, status) {
  return { id, title, notes, assignee_id, due_date, status, project_id: 'fgenergy',
    priority: id === 'floorplan' ? 'high' : 'normal', archived: false, version: 1 };
}

function demoState() {
  const stored = localStorage.getItem(demoKey);
  if (stored) {
    try {
      const current = JSON.parse(stored);
      if (Array.isArray(current.projects) && Array.isArray(current.tasks) && Array.isArray(current.members)) {
        return { ...current, activity: current.activity ?? [], records: current.records ?? [],
          tasks: current.tasks.map((task) => ({ priority: 'normal', archived: false, ...task })) };
      }
    } catch { /* Start from the sample data if browser storage contains invalid JSON. */ }
  }
  return {
    activity: [],
    records: [
      { id: 'release-approval', category: 'decision', project_id: 'fgenergy', task_id: 'floorplan',
        owner_id: 'operations', title: 'Approve Hall 13 layout release', due_date: '2027-01-18',
        state: 'open', details: { outcome: 'Confirm the final entrances and stand numbering.' }, version: 1 },
    ],
    projects: demoProjects,
    members: demoMembers,
    tasks: [
      sampleTask('floorplan', 'Approve Hall 13 floorplan', 'Confirm stand numbering and entrances.', 'operations', '2027-01-18', 'todo'),
      { ...sampleTask('release', 'Release floorplan to exhibitors', 'Share the approved version.', 'operations',
        '2027-01-20', 'todo'), is_milestone: true, depends_on: 'floorplan' },
      sampleTask('buyers', 'Confirm hosted buyers', 'Review the proposed delegation list.', 'buyers', '2027-01-25', 'todo'),
      sampleTask('kit', 'Finalize exhibitor sales kit', 'Prepare the Greek and English editions.', 'marketing', '2027-01-15', 'in_progress'),
      sampleTask('followup', 'Follow up with returning exhibitors', 'Prioritize exhibitors with an open quotation.', 'sales', '2027-01-22', 'in_progress'),
      sampleTask('partner', 'Confirm partner session time', 'Awaiting final availability from the partner.', 'buyers', '2027-01-19', 'blocked'),
      sampleTask('brand', 'Approve exhibition branding', 'Circulate the approved logo and message.', 'marketing', '2026-11-04', 'done'),
    ],
  };
}

function writeDemo(state) {
  localStorage.setItem(demoKey, JSON.stringify(state));
}

export const demoStore = {
  async read() { return demoState(); },
  async readActivity(id, from, until) {
    const items = demoState().activity.filter((item) => item.project_id === id);
    return from && until ? items.filter((item) => item.created_at >= from && item.created_at < until) : items.slice(0, 50);
  },
  async saveRecord(value, id) {
    const state = demoState();
    const previous = state.records.find((item) => item.id === id);
    if (id && (!previous || previous.version !== value.version)) {
      throw new BoardError('This record changed. Refresh the board and reopen it.', 409);
    }
    const saved = { ...recordFields(value), id: id || crypto.randomUUID(), version: id ? previous.version + 1 : 1 };
    const records = id ? state.records.map((item) => item.id === id ? saved : item) : [...state.records, saved];
    writeDemo({ ...state, records });
    return saved;
  },
  async saveProject(value, id) {
    const state = demoState();
    const fields = projectFields(value);
    if (state.projects.some((project) => project.id !== id && project.name.toLowerCase() === fields.name.toLowerCase())) {
      throw new BoardError('That project name already exists.', 409);
    }
    const project = { ...fields, id: id || crypto.randomUUID() };
    const projects = id ? state.projects.map((item) => item.id === id ? project : item) : [...state.projects, project];
    writeDemo({ ...state, projects });
    return project;
  },
  async saveTask(value, id) {
    const state = demoState();
    const previous = state.tasks.find((task) => task.id === id);
    if (id && (!previous || previous.version !== value.version)) {
      throw new BoardError('Someone updated this task. Refresh the board and reopen it.', 409);
    }
    const depends_on = Object.hasOwn(value, 'depends_on') ? value.depends_on || null : previous?.depends_on ?? null;
    const seen = new Set(id ? [id] : []);
    let preceding = depends_on;
    while (preceding) {
      if (seen.has(preceding)) throw new BoardError('This would create a circular dependency.', 409);
      seen.add(preceding);
      preceding = state.tasks.find((item) => item.id === preceding)?.depends_on;
    }
    const task = { ...taskFields(value), depends_on, id: id || crypto.randomUUID(),
      archived: value.archived ?? previous?.archived ?? false, version: id ? previous.version + 1 : 1 };
    const tasks = id ? state.tasks.map((item) => item.id === id ? task : item) : [...state.tasks, task];
    let kind = 'created';
    if (previous) {
      kind = previous.archived !== task.archived ? (task.archived ? 'archived' : 'restored')
        : previous.status !== task.status ? 'moved' : 'updated';
    }
    const activity = [{ id: crypto.randomUUID(), project_id: task.project_id, task_id: task.id,
      task_title: task.title, actor_name: 'Sample user', kind, previous_status: previous?.status,
      current_status: task.status, created_at: new Date().toISOString() }, ...state.activity];
    writeDemo({ ...state, tasks, activity });
    return task;
  },
};
