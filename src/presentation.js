import { priorities, stages } from '../shared/board.js';

export const statusLabel = Object.fromEntries(stages.map(({ id, name }) => [id, name]));
export const priorityLabel = Object.fromEntries(priorities.map(({ id, name }) => [id, name]));
const rank = Object.fromEntries(priorities.map(({ id }, index) => [id, index]));

export function todayISO() {
  const local = new Date();
  const part = (value) => String(value).padStart(2, '0');
  return `${local.getFullYear()}-${part(local.getMonth() + 1)}-${part(local.getDate())}`;
}

export function isOverdue(task, date) {
  return task.status !== 'done' && Boolean(task.due_date && task.due_date < date);
}

export function sortTasks(tasks, sort) {
  return [...tasks].sort((a, b) => {
    const dates = (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31');
    const priority = rank[b.priority ?? 'normal'] - rank[a.priority ?? 'normal'];
    if (sort === 'title') return a.title.localeCompare(b.title);
    return (sort === 'priority' ? priority || dates : dates || priority) || a.title.localeCompare(b.title);
  });
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function downloadCsv(project, tasks, owners) {
  const rows = [
    ['Project', 'Task', 'Status', 'Priority', 'Assignee', 'Due date', 'Workstream', 'Planning month', 'Planning window', 'Milestone', 'Notes', 'Archived'],
    ...tasks.map((task) => [project.name, task.title, statusLabel[task.status],
      priorityLabel[task.priority] ?? 'Normal', owners.get(task.assignee_id), task.due_date,
      task.workstream, task.plan_month, task.plan_window, task.is_milestone ? 'Yes' : 'No',
      task.notes, task.archived ? 'Yes' : 'No']),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${project.name.replace(/[/\\:*?"<>|]+/g, '-')}-tasks.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
