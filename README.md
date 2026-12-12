# Exhibition Board

A React project board for one exhibitions team. Set a target date, review completion
and blockers, and manage task status in **Board** or **List**. Use **Activity** to review
the most recent 50 task changes for a project. Search or filter tasks by owner,
priority, overdue status or archive state, and export the current result to CSV.
Move cards between columns by dragging them, or change **Status** in the task editor.
Use **Plan** to review workstreams, planning windows and milestones. A planning month sorts the Plan view, while a deadline is a specific date used for overdue tracking.
Archive a task to remove it from active views, and restore it from the **Archived** filter.

All enrolled members can see and edit all projects in the workspace. The sample
board starts with FGEnergy tasks and saves changes in the current browser.

## First run

Install Node.js 24. From this folder, run:

```powershell
npm ci
npm run dev
```

Open the URL Vite prints and select **Open sample board**. The sample workspace is available without a Supabase account. Its sample tasks do not enter the team database.

## Connect your Supabase Free project

1. Open **SQL Editor**. For a fresh install, run `supabase/schema.sql` once and then run `supabase/migrations/002_project_controls.sql` once. If you already ran the previous schema, run only the migration. It adds project details, priority, archiving, and task activity while preserving existing projects and tasks. Activity recording starts when the migration is applied. Then run `supabase/migrations/003_task_planning.sql` once to enable planning windows, workstreams and milestones. If you have already applied migration 002, apply only migration 003.
2. In **Authentication → Users**, create your users with email and passwords using the dashboard, and confirm the email addresses for your manually provisioned users. Disable public email sign-ups if the Supabase project is dedicated to this invitation-only board.
3. Add each user's Supabase Auth UUID and display name to the board membership table. For example, run the following in SQL Editor with the user's real UUID.

   ```sql
   insert into public.board_members (id, name)
   values ('00000000-0000-0000-0000-000000000000', 'Name Surname');
   ```

   An Auth account alone has no board access. The membership check runs inside PostgreSQL and applies both to direct browser requests and to Express requests.

4. Copy `.env.example` to `.env`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from your project's **Connect** dialog. Leave `VITE_API_URL` empty to use the direct Supabase connection. Restart Vite after editing environment variables.
5. Sign in with an enrolled user, create a project, and add a task. Have a second enrolled user sign in and refresh to verify that both accounts see the same data. To revoke access, remove that account's row from `board_members`.

Use the Supabase publishable key, which starts with `sb_publishable_`. Keep all passwords, secret keys, and real task data out of the repo.

## Deploy the React frontend to GitHub Pages

1. Create a dedicated repository and commit the contents of this folder to its `main` branch, including the hidden `.github` folder. GitHub Free offers Pages from public repositories.
2. In **Settings → Secrets and variables → Actions → Variables**, add repository variables named `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. These values are included in the public frontend build. Set `VITE_API_URL` only if you have a separately hosted Express API.
3. In **Settings → Pages**, set **Source** to **GitHub Actions**. Run **Deploy Exhibition Board to GitHub Pages** from the **Actions** tab, or push a change to `main`.
4. Open the published URL and sign in with a team account. Also verify from a signed-out browser and from an account without a membership row. GitHub Pages serves the frontend publicly. Supabase authorizes access to workspace data.

If you enable or change the Pages variables after the initial build, rerun the workflow to publish the new values. The workflow expects a project-site URL under your GitHub Pages domain and uses relative asset paths, so the repository name does not need to be hard-coded.

## Optional Node.js / Express API

The direct Supabase setup is the shortest path to a shared pilot, and teammates can use the deployed board while your PC is off. Express is included for when you want a separate API.

- Local development. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `VITE_API_URL=http://localhost:3001` in `.env`. Run `npm run api` and `npm run dev` in separate terminals. The API listens on loopback by default and allows `http://localhost:5173`.
- Hosted use. Run `npm run api` on a Node host that provides HTTPS. Use the host's listening address and port and set `API_ORIGINS=https://YOUR_ACCOUNT.github.io` to your Pages origin without the repository path. Set the Pages repository variable `VITE_API_URL` to the HTTPS API URL and redeploy. The API verifies the signed-in user's token with Supabase and forwards that identity for database access, so the same membership policies apply.

GitHub Pages serves static files. It cannot run the Express process. Hosting Express can introduce separate costs and availability limits. Supabase may pause a Free project after a week of low activity.

The SQLite database from the previous Windows app is separate from this project. This version starts with an empty Supabase workspace.

## Keep private project data out of Pages

Import internal project plans directly in the private Supabase project. Keep plan
documents and one-off import files outside the public GitHub repository. Files
named `*-private-import.sql` are ignored as a safeguard.

## Edition management

Apply `supabase/migrations/004_edition_management.sql` once after migration 003.
The existing board can still load before the update. The migration enables
edition registers, commercial targets and task prerequisites.

- **Portfolio** shows all editions and their opening dates, milestones and
  outstanding work. **Overview** shows the next seven days, risks, decisions
  and which prerequisite puts a task at risk.
- Each task can have one direct prerequisite. Risks propagate along chains,
  and the database rejects circular or cross-edition dependencies.
- **Registers** cover decisions, risks, exhibitors, budget, marketing,
  programme and B2B, on-site operations, documents and closeout. Entries
  can link to a task, an owner, a due date and an external source.
- **Report** uses the selected seven-day reporting period for completions
  and current board data for blockers, decisions, risks and the next seven days.
  Copy it into Teams or download the text. Archived tasks are excluded from
  current readiness and from reported completions.
- Exhibitor and budget figures come from the entries in the board's registers.
  CRM, approved SharePoint floorplans and Galaxy ERP can be linked as sources.
  Automated sync and separate edition-level permissions are outside this version.
