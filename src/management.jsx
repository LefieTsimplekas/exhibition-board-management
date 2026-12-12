import { useEffect, useRef, useState } from 'react';
import { httpsLink, recordCategories, recordStates } from '../shared/management.js';
import { formatDate } from './components.jsx';
import { addDays, editionHealth, editionSummary } from './edition.js';

const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const euro = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const ownerName = (owners, id) => owners.get(id) || 'Unassigned';

function Health({ project, summary, date }) {
  const label = editionHealth(project, summary, date);
  return <span className={`health${label === 'Needs attention' ? ' health-alert' : ''}`}>{label}</span>;
}

export function Portfolio({ projects, tasks, records, memberId, date, openEdition }) {
  const [mine, setMine] = useState(false);
  const items = projects.map((project) => {
    const editionTasks = tasks.filter((item) => item.project_id === project.id);
    const editionRecords = records.filter((item) => item.project_id === project.id);
    return { project, summary: editionSummary(editionTasks, editionRecords, date),
      assigned: editionTasks.some((task) => !task.archived && task.status !== 'done' && task.assignee_id === memberId) ||
        editionRecords.some((row) => row.state !== 'closed' && row.owner_id === memberId) };
  }).filter((item) => !mine || item.assigned).sort((a, b) =>
    (a.project.target_date || '9999-12-31').localeCompare(b.project.target_date || '9999-12-31'));
  return <section className="portfolio-page">
    <header className="project-header"><div><h1>Exhibition portfolio</h1></div>
      {memberId && <button aria-pressed={mine} onClick={() => setMine(!mine)}>My assigned editions</button>}</header>
    {items.length ? <div className="portfolio-grid">{items.map(({ project, summary }) => <article className="surface" key={project.id}>
      <div className="surface-heading">
        <h2><button className="text-button" onClick={() => openEdition(project.id)}>{project.name}</button></h2>
        <Health project={project} summary={summary} date={date} />
      </div>
      <dl className="portfolio-stats">
        <div><dt>Opening</dt><dd>{formatDate(project.target_date, true)}</dd></div>
        <div><dt>Completed</dt><dd>{summary.progress == null ? '—' : `${summary.progress}%`}</dd></div>
        <div><dt>Overdue tasks</dt><dd>{summary.overdue.length}</dd></div>
        <div><dt>Pending decisions</dt><dd>{summary.decisions.length}</dd></div>
      </dl>
      {summary.milestones[0] && <p className="next-milestone">Next milestone · {summary.milestones[0].title}
        {summary.milestones[0].due_date && ` · ${formatDate(summary.milestones[0].due_date)}`}</p>}
    </article>)}</div> : <p className="state">{mine ? 'You have no open assignments across editions.' : 'Create an edition to start building the portfolio.'}</p>}
  </section>;
}

function SummaryList({ title, items, render, empty }) {
  return <section className="surface">
    <div className="surface-heading"><h2>{title}</h2><span className="count">{items.length}</span></div>
    {items.length ? <ul className="summary-list">{items.slice(0, 6).map((item) => <li key={item.id}>{render(item)}</li>)}</ul>
      : <p className="state">{empty}</p>}
  </section>;
}

export function EditionOverview({ project, summary, records, owners, date, openTask, openRecord, crmResult }) {
  const renderTask = (task) => {
    const dependency = summary.dependencies.get(task.id);
    return <>
      <button className="text-button" onClick={() => openTask(task)}>{task.title}</button>
      <small>{ownerName(owners, task.assignee_id)} · {task.due_date ? formatDate(task.due_date) : 'No deadline'}</small>
      {dependency && <small className={dependency.atRisk ? 'late' : ''}>Waiting for {dependency.prerequisite.title}
        {' · '}{ownerName(owners, dependency.prerequisite.assignee_id)}
        {dependency.prerequisite.due_date && ` · ${formatDate(dependency.prerequisite.due_date)}`}</small>}
    </>;
  };
  const renderRecord = (record) => <>
    <button className="text-button" onClick={() => openRecord(record)}>{record.title}</button>
    <small>{ownerName(owners, record.owner_id)} · {record.due_date ? formatDate(record.due_date) : 'No deadline'}</small>
  </>;
  const pending = [...new Map([...summary.blockers, ...summary.overdue].map((task) => [task.id, task])).values()];
  return <div className="edition-overview">
    <div className="surface edition-readiness">
      <div><h2>Opening readiness</h2><Health project={project} summary={summary} date={date} /></div>
      {records && <dl className="portfolio-stats">
        {!crmResult && <>
          <div><dt>Confirmed exhibitors (board)</dt><dd>{summary.confirmed.length}</dd></div>
          <div><dt>Confirmed area (board)</dt><dd>{number.format(summary.area)} m²{project.target_area != null && ` / ${number.format(project.target_area)} m²`}</dd></div>
        </>}
        <div><dt>Holds due within 7 days</dt><dd>{summary.holds.length}</dd></div>
      </dl>}
    </div>
    <div className="panel-grid">
      <SummaryList title="Needs attention" items={pending} render={renderTask} empty="No blocked or overdue tasks." />
      <SummaryList title="Due in the next 7 days" items={summary.upcoming} render={renderTask} empty="No tasks due in the next 7 days." />
      <SummaryList title="Upcoming milestones" items={summary.milestones} render={renderTask} empty="No open milestones." />
      {records && <SummaryList title="Decisions awaiting approval" items={summary.decisions} render={renderRecord} empty="No pending decisions." />}
      {records && <SummaryList title="Open risks" items={summary.risks} render={renderRecord} empty="No open risks." />}
      {records && <SummaryList title="Stand holds to review" items={summary.holds} render={renderRecord} empty="No expiring or overdue holds." />}
    </div>
  </div>;
}

export function Register({ records, category, onCategory, owners, tasks, onCreate, onEdit, disabled }) {
  const current = recordCategories[category];
  const [query, setQuery] = useState('');
  const [state, setState] = useState('');
  const all = records.filter((item) => item.category === category);
  const search = query.trim().toLowerCase();
  const items = all.filter((item) => (!state || item.state === state) && (!search ||
    [item.title, item.notes, owners.get(item.owner_id), ...Object.values(item.details ?? {})]
      .join(' ').toLowerCase().includes(search))).sort((a, b) =>
    (a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31') || a.title.localeCompare(b.title));
  const totals = (field) => all.reduce((sum, item) => sum + (Number(item.details?.[field]) || 0), 0);
  const taskNames = new Map(tasks.map((task) => [task.id, task.title]));
  return <section className="register">
    <div className="register-header">
      <div className="register-picker"><label htmlFor="register-category">Register</label><select id="register-category" value={category} onChange={(event) => { onCategory(event.target.value); setQuery(''); setState(''); }}>
        {Object.entries(recordCategories).map(([id, definition]) => <option key={id} value={id}>{definition.label}</option>)}
      </select></div>
      <button className="primary" disabled={disabled} onClick={onCreate}>+ Add {current.item}</button>
    </div>
    <div className="filters task-filters">
      <input type="search" aria-label="Search register" placeholder={category === 'onsite' ? 'Search hall or issue' : 'Search register'}
        value={query} onChange={(event) => setQuery(event.target.value)} />
      <select aria-label="Filter register by status" value={state} onChange={(event) => setState(event.target.value)}>
        <option value="">All statuses</option>
        {recordStates.map((value, index) => <option value={value} key={value}>{current.states[index]}</option>)}
      </select>
    </div>
    {category === 'finance' && <dl className="surface portfolio-stats budget-totals">
      {['budget','committed','invoiced','paid','forecast'].map((field) => <div key={field}>
        <dt>{field === 'budget' ? 'Budgeted' : field[0].toUpperCase() + field.slice(1)}</dt><dd>{euro.format(totals(field))}</dd>
      </div>)}
      <div><dt>Forecast variance (forecasted items)</dt><dd>{all.some((item) => item.details?.forecast != null)
        ? euro.format(totals('forecast') - all.filter((item) => item.details?.forecast != null)
          .reduce((sum, item) => sum + (Number(item.details?.budget) || 0), 0)) : '—'}</dd></div>
    </dl>}
    <div className="record-list">
      {items.map((record) => {
        const url = httpsLink(record.reference_url);
        return <article className="surface" key={record.id}>
          <div className="surface-heading">
            <h2><button className="text-button" onClick={() => onEdit(record)}>{record.title}</button></h2>
            <span className="health">{current.states[recordStates.indexOf(record.state)]}</span>
          </div>
          <p className="record-meta">{current.owner}: {ownerName(owners, record.owner_id)}
            {record.due_date && ` · ${formatDate(record.due_date, true)}`}
            {record.task_id && ` · ${taskNames.get(record.task_id) ?? 'Linked task'}`}</p>
          {record.notes && <p className="record-notes">{record.notes}</p>}
          <dl className="record-details">{current.fields.filter(([key]) => record.details?.[key] != null).map(([key, label]) =>
            <div key={key}><dt>{label}</dt><dd>{record.details[key]}</dd></div>)}</dl>
          {url && <a href={url} target="_blank" rel="noreferrer">Open linked source</a>}
        </article>;
      })}
      {!items.length && <p className="state">{all.length ? 'No entries match the filters.' : `No entries in ${current.label.toLowerCase()}.`}</p>}
    </div>
  </section>;
}

export function RecordEditor({ record, category, members, tasks, busy, error, close, save }) {
  const dialog = useRef(null);
  const current = recordCategories[category];
  useEffect(() => { dialog.current.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="record-heading" onCancel={(event) => {
    event.preventDefault();
    if (!busy) close();
  }}>
    <header className="editor-header"><h2 id="record-heading">{record ? 'Edit' : 'Add'} {current.item}</h2>
      <button className="icon-button" aria-label="Close" disabled={busy} onClick={close}>×</button></header>
    {error && <p className="notice" role="alert">{error}</p>}
    <form className="fields" onSubmit={(event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      const details = Object.fromEntries(current.fields.map(([key]) => [key, values[`detail_${key}`]]));
      save({ ...values, details, category });
    }}>
      <label>Title<input name="title" autoFocus required maxLength={140} defaultValue={record?.title} /></label>
      <div className="form-row">
        <div className="field"><label htmlFor="record-owner">{current.owner}</label><select name="owner_id" id="record-owner"
          defaultValue={record?.owner_id ?? ''}><option value="">Unassigned</option>{members.map((member) =>
          <option value={member.id} key={member.id}>{member.name}</option>)}</select></div>
        <label>{category === 'exhibitor' ? 'Hold expiry' : 'Due date'}<input name="due_date" type="date" defaultValue={record?.due_date ?? ''} /></label>
      </div>
      <div className="form-row">
        <div className="field"><label htmlFor="record-state">Status</label><select name="state" id="record-state"
          defaultValue={record?.state ?? 'open'}>{recordStates.map((state, index) =>
          <option value={state} key={state}>{current.states[index]}</option>)}</select></div>
        <div className="field"><label htmlFor="record-task">Related task</label><select name="task_id" id="record-task"
          defaultValue={record?.task_id ?? ''}><option value="">No task linked</option>{tasks.filter((task) =>
          !task.archived || task.id === record?.task_id).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></div>
      </div>
      {current.fields.map(([key, label, type]) => <label key={key}>{label}<input name={`detail_${key}`} type={type ?? 'text'}
        min={type === 'number' ? 0 : undefined} step={type === 'number' ? '.01' : undefined}
        maxLength={240} defaultValue={record?.details?.[key] ?? ''} /></label>)}
      <label>Link to source<input name="reference_url" type="url" maxLength={2048} defaultValue={record?.reference_url} /></label>
      <label>Notes<textarea name="notes" rows="3" maxLength={2000} defaultValue={record?.notes} /></label>
      <div className="actions"><button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save entry'}</button></div>
    </form>
  </dialog>;
}

function boundary(day) {
  return new Date(`${day}T00:00:00`).toISOString();
}

function reportText({ project, summary, activity, owners, end, today, registersAvailable, crmResult }) {
  const current = new Map(summary.active.map((task) => [task.id, task]));
  const completed = [...new Map(activity.filter((entry) => entry.current_status === 'done' &&
    entry.previous_status !== 'done' && current.get(entry.task_id)?.status === 'done')
    .map((entry) => [entry.task_id, current.get(entry.task_id)])).values()];
  const describe = (item) => `- ${item.title} | ${ownerName(owners, item.assignee_id ?? item.owner_id)} | ${item.due_date || 'No date'}`;
  const describeTask = (item) => {
    const predecessor = summary.dependencies.get(item.id)?.prerequisite;
    return describe(item) + (predecessor ? ` | Waiting for ${predecessor.title} (${ownerName(owners, predecessor.assignee_id)}, ${predecessor.due_date || 'no date'})` : '');
  };
  const list = (items, render = describe) => items.length ? items.map(render) : ['- None'];
  return [
    `# ${project.name} — Weekly status`, `Week: ${addDays(end,-6)} to ${end}`,
    `Current status as of ${today}: ${editionHealth(project, summary, today)}`,
    `Opening: ${project.target_date || 'Date not set'}`, '',
    '## Completed this week', ...list(completed), '',
    '## Blocked or at risk now', ...list(summary.blockers, describeTask), '',
    '## Overdue now', ...list(summary.overdue, describeTask), '',
    '## Decisions awaiting approval', ...list(summary.decisions), '',
    '## Open risks', ...list(summary.risks), '',
    '## Next 7 days', ...list(summary.upcoming, describeTask), '',
    '## Exhibitor figures',
    ...(crmResult ? [
      `- CRM snapshot at ${crmResult.refreshedAt}`,
      `- ${number.format(crmResult.figures.confirmed_exhibitors)} confirmed exhibitors`,
      `- ${number.format(crmResult.figures.confirmed_sqm)} m² confirmed${project.target_area != null ? ` / ${number.format(project.target_area)} m² target` : ''}`,
      `- ${number.format(crmResult.figures.proposal_count)} open proposals`,
      `- ${number.format(crmResult.figures.confirmed_missing_stand)} confirmed exhibitors missing a stand`,
    ] : registersAvailable ? [`- ${summary.confirmed.length} confirmed exhibitors in the register`,
      `- ${number.format(summary.area)} m² confirmed${project.target_area != null ? ` / ${number.format(project.target_area)} m² target` : ''}`,
      `- ${summary.holds.length} stands held with expiry within 7 days or overdue`] :
      ['- The exhibitor register is unavailable.']),
  ].join('\n');
}

export function WeeklyReport({ store, project, summary, owners, today, revision, registersAvailable, crmResult }) {
  const [end, setEnd] = useState(today);
  const [result, setResult] = useState({ loading: true, entries: [], error: '' });
  const [feedback, setFeedback] = useState('');
  const projectId = project.id;
  useEffect(() => {
    if (!end) return;
    let active = true;
    setFeedback('');
    setResult({ loading: true, entries: [], error: '' });
    store.readActivity(projectId, boundary(addDays(end, -6)), boundary(addDays(end, 1))).then(
      (entries) => { if (active) setResult({ loading: false, entries, error: '' }); },
      (error) => { if (active) setResult({ loading: false, entries: [], error: error.message }); },
    );
    return () => { active = false; };
  }, [store, projectId, end, revision]);
  const report = end && !result.loading && !result.error ?
    reportText({ project, summary, activity: result.entries, owners, end, today, registersAvailable, crmResult }) : '';
  return <section className="report">
    <div className="register-header">
      <label>Week ending <input type="date" max={today} value={end} onChange={(event) => setEnd(event.target.value)} /></label>
      <div className="project-actions">
        <button disabled={!report} onClick={async () => {
          try {
            await navigator.clipboard.writeText(report);
            setFeedback('Report copied.');
          } catch { setFeedback('Copy unavailable. Use Download report.'); }
        }}>Copy report</button>
        <button disabled={!report} onClick={() => {
          const object = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
          const link = document.createElement('a');
          link.href = object;
          link.download = `weekly-status-${end}.txt`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(object), 1000);
        }}>Download report</button>
      </div>
    </div>
    {feedback && <p role="status">{feedback}</p>}
    {result.error && <p className="notice" role="alert">{result.error}</p>}
    {end && result.loading && <p className="state">Loading the reporting week…</p>}
    {!end && <p className="state">Choose a week ending date.</p>}
    {report && <pre className="surface report-body">{report}</pre>}
  </section>;
}
