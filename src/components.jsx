import { useEffect, useRef } from 'react';
import { priorities, stages } from '../shared/board.js';
import { isOverdue, priorityLabel, statusLabel } from './presentation.js';

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(value, long = false) {
  return value ? (long ? longDate : shortDate).format(new Date(`${value}T00:00:00`)) : '—';
}

export function Editor({ mode, task, project, members, dependencies, busy, error, onSubmit, onArchive, onClose }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  const editingProject = mode === 'project';
  return <dialog ref={dialog} onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }} aria-labelledby="editor-heading">
    <header className="editor-header">
      <h2 id="editor-heading">{editingProject ? project ? 'Edit project' : 'New project' : task ? 'Edit task' : 'New task'}</h2>
      <button className="icon-button" aria-label="Close" disabled={busy} onClick={onClose}>×</button>
    </header>
    {error && <p className="notice" role="alert">{error}</p>}
    <form className="fields" onSubmit={(event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      onSubmit(editingProject ? values : { ...values, is_milestone: values.is_milestone === 'on' });
    }}>
      {editingProject ? <>
        <label>Project name<input autoFocus name="name" required maxLength={100} defaultValue={project?.name} /></label>
        <label>Target date<input name="target_date" type="date" defaultValue={project?.target_date ?? ''} /></label>
        {dependencies && <label>Confirmed area target (m²)<input name="target_area" type="number" step="0.01"
          min="0" max="1000000000" defaultValue={project?.target_area ?? ''} /></label>}
        <label>Description<textarea name="description" rows="3" maxLength={500} defaultValue={project?.description} /></label>
      </> : <>
        <label>Task name<input autoFocus name="title" defaultValue={task?.title} required maxLength={140} /></label>
        <div className="form-row">
          <div className="field"><label htmlFor="task-assignee">Assignee</label><select id="task-assignee"
            name="assignee_id" defaultValue={task?.assignee_id ?? ''}>
            <option value="">Unassigned</option>
            {members.map((member) => <option value={member.id} key={member.id}>{member.name}</option>)}
          </select></div>
          <label>Due date<input name="due_date" type="date" defaultValue={task?.due_date ?? ''} /></label>
        </div>
        <div className="form-row">
          <div className="field"><label htmlFor="task-status">Status</label><select id="task-status" name="status" defaultValue={task?.status ?? mode}>
            {stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
          </select></div>
          <div className="field"><label htmlFor="task-priority">Priority</label><select id="task-priority" name="priority" defaultValue={task?.priority ?? 'normal'}>
            {priorities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></div>
        </div>
        {dependencies && <div className="field"><label htmlFor="task-prerequisite">Waiting for task</label>
          <select id="task-prerequisite" name="depends_on" defaultValue={task?.depends_on ?? ''}>
            <option value="">No prerequisite</option>
            {dependencies.filter((item) => item.id !== task?.id && (!item.archived || item.id === task?.depends_on))
              .map((item) => <option key={item.id} value={item.id}>{item.title}{item.archived ? ' (archived)' : ''}</option>)}
          </select></div>}
        <details className="planning-fields" open={Boolean(task?.workstream || task?.plan_window || task?.plan_month || task?.is_milestone)}>
          <summary>Planning details</summary>
          <div className="form-row">
            <label>Workstream<input name="workstream" maxLength={80} defaultValue={task?.workstream} /></label>
            <label>Planning month<input type="month" name="plan_month" defaultValue={task?.plan_month ?? ''} /></label>
          </div>
          <label>Planning window<input name="plan_window" maxLength={100} defaultValue={task?.plan_window} placeholder="e.g. Early February" /></label>
          <label className="milestone-option"><input name="is_milestone" type="checkbox" defaultChecked={task?.is_milestone} />Milestone</label>
        </details>
        <label>Notes<textarea name="notes" rows="4" maxLength={2000} defaultValue={task?.notes} /></label>
      </>}
      <div className="actions">
        {task && <button type="button" className="archive-action" disabled={busy}
          onClick={() => onArchive(task)}>{task.archived ? 'Restore task' : 'Archive task'}</button>}
        <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : task || project ? 'Save changes' : editingProject ? 'Create project' : 'Add task'}</button>
      </div>
    </form>
  </dialog>;
}

export function Priority({ value = 'normal' }) {
  return <span className={`priority ${value}`}>{priorityLabel[value]}</span>;
}

export function TaskCard({ task, owner, onEdit, date, onDrag, dependency }) {
  return <button type="button" className="task-card" draggable onClick={() => onEdit(task)}
    onDragStart={(event) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', task.id);
      onDrag(task.id);
    }} onDragEnd={() => onDrag('')}>
    <span className="card-title"><strong>{task.title}</strong><Priority value={task.priority} /></span>
    {task.is_milestone && <span className="milestone-marker">◆ Milestone</span>}
    {dependency && <span className={`task-dependency${dependency.atRisk ? ' late' : ''}`}>
      Waiting for {dependency.prerequisite.title}</span>}
    {task.notes && <span className="task-notes">{task.notes}</span>}
    <span className="task-meta">
      <span className="owner"><span className="avatar" aria-hidden="true">{owner ? owner.slice(0, 1).toUpperCase() : '–'}</span>{owner || 'Unassigned'}</span>
      {task.due_date && <time className={isOverdue(task, date) ? 'late' : ''} dateTime={task.due_date}>{formatDate(task.due_date)}</time>}
    </span>
  </button>;
}

const actionText = {
  created: 'added',
  updated: 'updated',
  archived: 'archived',
  restored: 'restored',
  moved: 'moved',
};

export function Activity({ items, loading, error }) {
  if (loading) return <p className="state">Loading activity…</p>;
  if (error) return <p className="notice" role="alert">{error}</p>;
  if (!items.length) return <p className="state">Task changes will appear here.</p>;
  return <ol className="activity">
    {items.map((item) => <li key={item.id}>
      <span className={`activity-dot ${item.kind}`} aria-hidden="true" />
      <div><p><strong>{item.actor_name || 'System'}</strong> {actionText[item.kind]} <strong>{item.task_title}</strong>
        {item.kind === 'moved' && ` from ${statusLabel[item.previous_status]} to ${statusLabel[item.current_status]}`}</p>
        <time dateTime={item.created_at}>{dateTime.format(new Date(item.created_at))}</time></div>
    </li>)}
  </ol>;
}
