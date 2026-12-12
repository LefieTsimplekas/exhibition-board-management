import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { priorities, stages } from '../shared/board.js';
import { auth, demoStore, liveStore } from './data.js';
import { Activity, Editor, formatDate, Priority, TaskCard } from './components.jsx';
import { downloadCsv, isOverdue, sortTasks, statusLabel, todayISO } from './presentation.js';
import { EditionOverview, Portfolio, RecordEditor, Register, WeeklyReport } from './management.jsx';
import { editionSummary } from './edition.js';
import { CrmCommercial, useCrmFigures } from './CrmCommercial.jsx';
import './style.css';

const initialBoard = { projects: [], members: [], tasks: [], records: null };
const taskViews = ['board', 'list', 'plan'];
function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">▥</span><strong>Exhibition Board</strong></div>;
}

function SignIn({ onDemo }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const result = await auth.auth.signInWithPassword({
        email: form.get('email').trim(), password: form.get('password'),
      });
      if (result.error) setError(result.error.message);
    } catch {
      setError('Could not connect. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return <main className="entry">
    <Brand />
    <h1>Sign in</h1>
    {error && <p className="notice" role="alert">{error}</p>}
    {auth && <form className="fields" onSubmit={submit}>
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>}
    {!auth && <p>The team workspace needs a Supabase connection.</p>}
    <button className="entry-demo" onClick={onDemo}>Open sample board</button>
  </main>;
}

function Workspace({ demo, session, onExit }) {
  const store = demo ? demoStore : liveStore;
  const [board, setBoard] = useState(initialBoard);
  const [projectId, setProjectId] = useState('');
  const [view, setView] = useState('overview');
  const [portfolio, setPortfolio] = useState(false);
  const [category, setCategory] = useState('decision');
  const [recordEditor, setRecordEditor] = useState(null);
  const [query, setQuery] = useState('');
  const [assignee, setAssignee] = useState('');
  const [priority, setPriority] = useState('');
  const [workstream, setWorkstream] = useState('');
  const [sort, setSort] = useState('due');
  const [scope, setScope] = useState('all');
  const [editor, setEditor] = useState(null);
  const [readError, setReadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [editorError, setEditorError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exitError, setExitError] = useState('');
  const [activity, setActivity] = useState({ items: [], loading: true, error: '' });
  const [activityVersion, setActivityVersion] = useState(0);
  const [dragging, setDragging] = useState('');
  const [dropTarget, setDropTarget] = useState('');
  const requestId = useRef(0);
  const writeInProgress = useRef(false);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setReadError('');
    setActionError('');
    try {
      const state = await store.read();
      if (id === requestId.current) {
        setBoard(state);
        setActivityVersion((version) => version + 1);
      }
    } catch (problem) {
      if (id === requestId.current) {
        setReadError(problem.message);
        if (problem.status === 401 || problem.status === 403) setBoard(initialBoard);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [store]);

  useEffect(() => {
    refresh();
    return () => { requestId.current++; };
  }, [refresh]);

  const project = board.projects.find((item) => item.id === projectId) ?? board.projects[0];
  const activeProjectId = project?.id;
  const connectedEdition = !demo && project?.name.trim().toLowerCase() === 'fgenergy 2027';
  const crm = useCrmFigures(connectedEdition ? activeProjectId : null);
  useEffect(() => {
    if (view !== 'activity' || !activeProjectId) return;
    let active = true;
    setActivity({ items: [], loading: true, error: '' });
    store.readActivity(activeProjectId).then(
      (items) => { if (active) setActivity({ items, loading: false, error: '' }); },
      (problem) => { if (active) setActivity({ items: [], loading: false, error: problem.message }); },
    );
    return () => { active = false; };
  }, [view, activeProjectId, store, activityVersion]);

  const tasks = board.tasks.filter((task) => task.project_id === activeProjectId);
  const activeTasks = tasks.filter((task) => !task.archived);
  const workstreams = [...new Set(tasks.map((task) => task.workstream).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  const owners = new Map(board.members.map((member) => [member.id, member.name]));
  const myId = session?.user.id;
  const date = todayISO();
  const managementEnabled = Array.isArray(board.records);
  const records = (board.records ?? []).filter((item) => item.project_id === activeProjectId);
  const summary = editionSummary(tasks, records, date);
  const search = query.trim().toLowerCase();
  const done = activeTasks.filter((task) => task.status === 'done').length;
  const blocked = summary.blockers.length;
  const overdue = activeTasks.filter((task) => isOverdue(task, date)).length;
  const percent = activeTasks.length ? Math.round(done / activeTasks.length * 100) : 0;
  const visible = sortTasks(tasks.filter((task) => {
    if (Boolean(task.archived) !== (scope === 'archived')) return false;
    if (scope === 'mine' && task.assignee_id !== myId) return false;
    if (scope === 'overdue' && !isOverdue(task, date)) return false;
    if (scope === 'blocked' && task.status !== 'blocked' && !summary.dependencies.get(task.id)?.atRisk) return false;
    if (scope === 'milestones' && !task.is_milestone) return false;
    return (!workstream || task.workstream === workstream) && (!priority || (task.priority ?? 'normal') === priority) &&
      (!assignee || (task.assignee_id || 'unassigned') === assignee) &&
      (!search || `${task.title} ${task.notes} ${task.workstream ?? ''} ${task.plan_window ?? ''}`.toLowerCase().includes(search));
  }), sort);

  const planned = [...visible].sort((a, b) => {
    const month = (task) => task.plan_month || task.due_date?.slice(0, 7) || '9999-12';
    return month(a).localeCompare(month(b)) ||
      (a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31');
  });

  function chooseProject(id) {
    setPortfolio(false);
    setView('overview');
    setProjectId(id);
    setScope('all');
    setQuery('');
    setAssignee('');
    setPriority('');
    setWorkstream('');
    setActionError('');
  }

  function openEditor(next) {
    setEditorError('');
    setEditor(next);
  }

  function chooseScope(next) {
    setScope(next);
    if (!taskViews.includes(view)) setView('board');
  }

  async function runWrite(action, onError) {
    if (writeInProgress.current || loading || readError) return;
    writeInProgress.current = true;
    setSaving(true);
    setEditorError('');
    setActionError('');
    try {
      await action();
    } catch (problem) {
      onError(problem.message);
    } finally {
      writeInProgress.current = false;
      setSaving(false);
    }
  }

  async function saveTask(values, existing) {
    const saved = await store.saveTask({
      ...values, project_id: activeProjectId, version: existing?.version,
    }, existing?.id);
    setBoard((previous) => ({
      ...previous, tasks: existing
        ? previous.tasks.map((task) => task.id === saved.id ? saved : task)
        : [...previous.tasks, saved],
    }));
    setActivityVersion((version) => version + 1);
  }

  function submit(values) {
    return runWrite(async () => {
      if (editor.mode === 'project') {
        const saved = await store.saveProject(values, editor.project?.id);
        setBoard((previous) => ({
          ...previous, projects: (editor.project
            ? previous.projects.map((item) => item.id === saved.id ? saved : item)
            : [...previous.projects, saved]).sort((a, b) => a.name.localeCompare(b.name)),
        }));
        if (!editor.project) chooseProject(saved.id);
      } else {
        await saveTask(values, editor.task);
      }
      setEditor(null);
    }, setEditorError);
  }

  function openRecord(record) {
    setEditorError('');
    setRecordEditor({ category: record?.category ?? category, record });
  }

  function saveRecord(fields) {
    return runWrite(async () => {
      const current = recordEditor.record;
      const saved = await store.saveRecord({
        ...fields, project_id: activeProjectId, version: current?.version,
      }, current?.id);
      setBoard((previous) => ({
        ...previous, records: current ? previous.records.map((item) => item.id === saved.id ? saved : item)
          : [...previous.records, saved],
      }));
      setRecordEditor(null);
    }, setEditorError);
  }

  function archive(task) {
    return runWrite(async () => {
      await saveTask({ ...task, archived: !task.archived }, task);
      setEditor(null);
    }, setEditorError);
  }

  function drop(event, status) {
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain');
    const task = dragging === id ? visible.find((item) => item.id === id) : null;
    setDragging('');
    setDropTarget('');
    if (task && task.status !== status && !task.archived) {
      runWrite(() => saveTask({ ...task, status }, task), setActionError);
    }
  }

  async function exit() {
    setExitError('');
    try { await onExit(); }
    catch (problem) { setExitError(problem.message); }
  }

  const edit = (task) => openEditor({ mode: task.status, task });
  const unavailable = loading || saving || !!readError;
  const scopes = [
    { id: 'all', name: 'Active tasks' },
    ...(myId ? [{ id: 'mine', name: 'My tasks' }] : []),
    { id: 'overdue', name: 'Overdue' },
    { id: 'blocked', name: 'Blocked or at risk' },
    { id: 'milestones', name: 'Milestones' },
    { id: 'archived', name: 'Archived' },
  ];

  return <div className="layout">
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Editions">
        <button className={portfolio ? 'active' : ''} disabled={saving} onClick={() => setPortfolio(true)}>Portfolio</button>
        <div className="nav-heading"><h2>Editions</h2>
          <button className="icon-button" aria-label="New project" disabled={unavailable}
            onClick={() => openEditor({ mode: 'project' })}>+</button>
        </div>
        {board.projects.map((item) => <button key={item.id} className={!portfolio && item.id === activeProjectId ? 'active' : ''}
          aria-current={!portfolio && item.id === activeProjectId ? 'page' : undefined} disabled={saving}
          onClick={() => chooseProject(item.id)}>
          <span className="project-dot" />{item.name}
        </button>)}
      </nav>
      <footer>
        <span className="avatar" aria-hidden="true">{demo ? 'S' : session.user.email?.[0]?.toUpperCase()}</span>
        <div><strong>{demo ? 'Sample board' : owners.get(myId) || 'Team workspace'}</strong>
          <button className="text-button" onClick={exit}>{demo ? 'Exit sample board' : 'Sign out'}</button></div>
        {exitError && <p role="alert">{exitError}</p>}
      </footer>
    </aside>
    <main className="workspace">
      <div className="topline">
        <span>{demo ? 'Sample workspace · changes saved in this browser' : 'Team workspace'}</span>
        <button onClick={refresh} disabled={loading || saving}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
      {(readError || actionError) && <p className="notice" role="alert">{readError || actionError}</p>}
      {!portfolio && !project && !loading && !readError && <section className="empty-start">
        <h1>Projects</h1><p>Create a project to start assigning tasks.</p>
        <button className="primary" onClick={() => openEditor({ mode: 'project' })}>+ New project</button>
      </section>}
      {portfolio && <Portfolio projects={board.projects} tasks={board.tasks} records={board.records ?? []}
        memberId={myId} date={date} openEdition={chooseProject} />}
      {!portfolio && project && <>
        <header className="project-header">
          <div className="project-intro">
            <h1>{project.name}</h1>
            {project.description && <p className="project-description">{project.description}</p>}
            {project.target_date && <p className="project-target">Opening <time dateTime={project.target_date}>{formatDate(project.target_date, true)}</time></p>}
          </div>
          <div className="project-actions">
            <button disabled={unavailable} onClick={() => openEditor({ mode: 'project', project })}>Edit project</button>
            <button className="primary" disabled={unavailable} onClick={() => openEditor({ mode: 'todo' })}>+ Add task</button>
          </div>
        </header>
        <section className="overview" aria-label="Project progress">
          <div className="metric progress-metric">
            <span>Completed</span><strong>{percent}%</strong>
            <progress value={done} max={activeTasks.length || 1} aria-label="Completed tasks" />
            <small>{done} of {activeTasks.length} tasks</small>
          </div>
          <button className="metric" onClick={() => chooseScope('all')} aria-pressed={scope === 'all' && taskViews.includes(view)}>
            <span>Active tasks</span><strong>{activeTasks.length}</strong>
          </button>
          <button className="metric" onClick={() => chooseScope('blocked')} aria-pressed={scope === 'blocked' && taskViews.includes(view)}>
            <span>Blocked or at risk</span><strong>{blocked}</strong>
          </button>
          <button className="metric" onClick={() => chooseScope('overdue')} aria-pressed={scope === 'overdue' && taskViews.includes(view)}>
            <span>Overdue</span><strong>{overdue}</strong>
          </button>
        </section>
        <div className="toolbar">
          <div className="view-switch" aria-label="View">
            {['overview', ...taskViews, 'registers', 'report', 'activity'].map((tab) => <button key={tab} aria-pressed={view === tab}
              onClick={() => setView(tab)}>{tab[0].toUpperCase() + tab.slice(1)}</button>)}
          </div>
          {taskViews.includes(view) && <button disabled={!visible.length} onClick={() => downloadCsv(project, view === 'plan' ? planned : visible, owners)}>Export CSV</button>}
        </div>
        {view === 'overview' && <>
          {connectedEdition && <CrmCommercial {...crm} />}
          <EditionOverview project={project} summary={summary} records={board.records} crmResult={crm.result}
            owners={owners} date={date} openTask={edit} openRecord={openRecord} />
        </>}
        {view === 'registers' && (managementEnabled ? <Register category={category} onCategory={setCategory}
          records={records} owners={owners} tasks={tasks} onCreate={() => openRecord()} onEdit={openRecord}
          disabled={unavailable} /> : <p className="notice">Apply the edition management update in Supabase to enable registers and task dependencies.</p>)}
        {view === 'report' && <WeeklyReport key={project.id} store={store} project={project} summary={summary}
          owners={owners} today={date} revision={activityVersion} registersAvailable={managementEnabled} crmResult={crm.result} />}
        {view === 'activity' && <Activity {...activity} />}
        {taskViews.includes(view) && <>
          <div className="filters task-filters">
            <input type="search" aria-label="Search tasks" placeholder="Search tasks" value={query} onChange={(event) => setQuery(event.target.value)} />
            <select aria-label="Task scope" value={scope} onChange={(event) => setScope(event.target.value)}>
              {scopes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <select aria-label="Filter by assignee" value={assignee} onChange={(event) => setAssignee(event.target.value)}>
              <option value="">All assignees</option><option value="unassigned">Unassigned</option>
              {board.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
            <select aria-label="Filter by priority" value={priority} onChange={(event) => setPriority(event.target.value)}>
              <option value="">All priorities</option>
              {priorities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            {workstreams.length > 0 && <select aria-label="Filter by workstream" value={workstream} onChange={(event) => setWorkstream(event.target.value)}>
              <option value="">All workstreams</option>
              {workstreams.map((name) => <option key={name}>{name}</option>)}
            </select>}
            {view !== 'plan' && <select aria-label="Sort tasks" value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="due">Due date first</option><option value="priority">Priority first</option><option value="title">Task name</option>
            </select>}
          </div>
          {view === 'plan' ? <div className="list-wrap"><table className="plan-table">
            <thead><tr><th>Planned period</th><th>Task or milestone</th><th>Workstream</th><th>Deadline</th><th>Status</th><th>Waiting for</th></tr></thead>
            <tbody>{planned.map((task) => <tr key={task.id}>
              <td>{task.plan_window || task.plan_month || '—'}</td>
              <td>{task.is_milestone && <span className="milestone-marker" aria-label="Milestone">◆ </span>}
                <button className="text-button" onClick={() => edit(task)}>{task.title}</button></td>
              <td>{task.workstream || '—'}</td><td>{formatDate(task.due_date, true)}</td><td>{statusLabel[task.status]}</td><td>{summary.dependencies.get(task.id)?.prerequisite.title || '—'}</td>
            </tr>)}
            {!planned.length && <tr><td colSpan="6">No tasks match.</td></tr>}</tbody>
          </table></div> : view === 'board' && scope !== 'archived' ? <div className="board">
            {stages.map((stage) => {
              const items = visible.filter((task) => task.status === stage.id);
              return <section className={`column ${stage.id}${dropTarget === stage.id ? ' drop-target' : ''}`}
                aria-label={stage.name} key={stage.id} onDragOver={(event) => {
                  if (!dragging || unavailable) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDropTarget(stage.id);
                }} onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget('');
                }} onDrop={(event) => drop(event, stage.id)}>
                <header><h2><span className="status-dot" />{stage.name}<small>{items.length}</small></h2>
                  <button className="icon-button" aria-label={`Add task to ${stage.name}`}
                    disabled={unavailable} onClick={() => openEditor({ mode: stage.id })}>+</button>
                </header>
                {items.map((task) => <TaskCard task={task} key={task.id} owner={owners.get(task.assignee_id)}
                  onEdit={edit} date={date} dependency={summary.dependencies.get(task.id)} onDrag={(id) => { setDragging(id); if (!id) setDropTarget(''); }} />)}
                {!items.length && <p className="column-empty">No tasks</p>}
              </section>;
            })}
          </div> : <div className="list-wrap"><table>
            <thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th></tr></thead>
            <tbody>{visible.map((task) => <tr key={task.id}>
              <td><button className="text-button" onClick={() => edit(task)}>{task.title}</button></td>
              <td>{statusLabel[task.status]}</td><td><Priority value={task.priority} /></td>
              <td>{owners.get(task.assignee_id) || 'Unassigned'}</td>
              <td className={isOverdue(task, date) ? 'late' : ''}>{formatDate(task.due_date)}</td>
            </tr>)}
            {!visible.length && <tr><td colSpan="5">No tasks match.</td></tr>}</tbody>
          </table></div>}
        </>}
      </>}
    </main>
    {recordEditor && <RecordEditor {...recordEditor} members={board.members} tasks={tasks} busy={saving}
      error={editorError} close={() => setRecordEditor(null)} save={saveRecord} />}
    {editor && <Editor {...editor} members={board.members} dependencies={managementEnabled ? tasks : null} busy={saving} error={editorError} onSubmit={submit}
      onArchive={archive} onClose={() => setEditor(null)} />}
  </div>;
}
function App() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(!auth);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    if (!auth) return;
    const { data: { subscription } } = auth.auth.onAuthStateChange((_event, current) => {
      setSession(current);
      setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  if (demo) return <Workspace key="demo" demo onExit={() => setDemo(false)} />;
  if (session) return <Workspace key={session.user.id} session={session} onExit={async () => {
    const result = await auth.auth.signOut({ scope: 'local' });
    if (result.error) throw result.error;
  }} />;
  if (!ready) return <main className="entry"><Brand /><p>Loading workspace…</p></main>;
  return <SignIn onDemo={() => setDemo(true)} />;
}

createRoot(document.getElementById('root')).render(<App />);
