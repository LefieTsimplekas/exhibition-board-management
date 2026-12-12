import { isOverdue } from './presentation.js';

export function addDays(day, offset) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function dependencyStatus(task, tasks, date) {
  let predecessorId = task.depends_on;
  const seen = new Set([task.id]);
  let prerequisite;
  while (predecessorId && !seen.has(predecessorId)) {
    seen.add(predecessorId);
    const upstream = tasks.get(predecessorId);
    if (!upstream || upstream.status === 'done') break;
    prerequisite ??= upstream;
    if (upstream.archived || upstream.status === 'blocked' || isOverdue(upstream, date) ||
        (task.due_date && upstream.due_date && upstream.due_date > task.due_date)) {
      return { prerequisite: upstream, atRisk: true };
    }
    predecessorId = upstream.depends_on;
  }
  return prerequisite ? { prerequisite, atRisk: false } : null;
}

export function editionSummary(tasks, records, date) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const active = tasks.filter((task) => !task.archived);
  const open = active.filter((task) => task.status !== 'done');
  const end = addDays(date, 7);
  const byDate = (a, b) => (a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31');
  const dependencies = new Map(open.map((task) => [task.id, dependencyStatus(task, byId, date)]));
  const blockers = open.filter((task) => task.status === 'blocked' || dependencies.get(task.id)?.atRisk).sort(byDate);
  const overdue = open.filter((task) => isOverdue(task, date)).sort(byDate);
  const upcoming = open.filter((task) => task.due_date && task.due_date >= date && task.due_date <= end).sort(byDate);
  const milestones = open.filter((task) => task.is_milestone).sort(byDate);
  const decisions = records.filter((row) => row.category === 'decision' && row.state !== 'closed').sort(byDate);
  const risks = records.filter((row) => row.category === 'risk' && row.state !== 'closed').sort(byDate);
  const commercial = records.filter((row) => row.category === 'exhibitor');
  const confirmed = commercial.filter((row) => row.state === 'closed');
  const holds = commercial.filter((row) => row.state === 'in_progress' && row.due_date && row.due_date <= end).sort(byDate);
  const area = confirmed.reduce((sum, row) => sum + (Number(row.details?.area) || 0), 0);
  return { active, open, dependencies, blockers, overdue, upcoming, milestones, decisions, risks, confirmed, holds, area,
    progress: active.length ? Math.round((active.length - open.length) / active.length * 100) : null };
}

export function editionHealth(project, summary, date) {
  if (summary.blockers.length || summary.overdue.length ||
      summary.decisions.some((row) => row.due_date && row.due_date < date)) return 'Needs attention';
  if (!project.target_date || !summary.active.length) return 'Plan incomplete';
  if (project.target_date < date) return 'Opening date passed';
  if (summary.open.some((task) => !task.due_date && task.is_milestone)) return 'Milestone dates needed';
  return 'No urgent blockers';
}
