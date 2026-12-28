# Club Desk Help Guide

This is the official, source-verified UI and workflow guide for **Club Desk** (Campus Circle). Every screen name, tab label, button label, icon, screen location, role restriction, and step below is verified directly against the actual Club Desk source code.

> **Important Note on Roles & Access**
> - **Managers / Organizers:** Users with role `Secretary` or `Event lead`. Only managers can create, edit, or cancel events; create, edit, assign, approve, reject, or delete/archive tasks; view event registrations; access **Selection Center**; and access **Email Center**.
> - **Team Members:** Other non-Student club roles (for example, `Operations`). Can view Dashboard, Events, Task Board, Team Management, Opportunity Hub, My Applications, and Activity. Can submit evidence and report blockers **only on tasks assigned to them**, and resolve blockers on their own tasks.
> - **Students:** Self-registered accounts (`Student` role). Same workspace navigation as Team Members (no **Selection Center** or **Email Center**, no event/task management buttons).

---

## Navigation Overview (Left Sidebar)

Once signed in, the dark **left sidebar** stays visible on desktop (and wraps cleanly at the top on small screens).

- **Brand header** (top of left sidebar): Purple rounded square with `✳` mark and **Club Desk** / `Campus Circle · Ecosystem`.
- **Main navigation** (`aria-label="Main navigation"`):
  1. **Dashboard** (`#nav-dashboard`) — 4-rectangle grid icon. Opens the club overview.
  2. **Events** (`#nav-events`) — Calendar icon. Opens the Club Events gallery.
  3. **Task Board** (`#nav-board`) — 3-column kanban bars icon. Opens the most recently viewed (or first) event's Task Board.
  4. **Team Management** (`#nav-team`) — People/users icon. Opens the member directory and workload view.
  5. **Opportunity Hub** (`#nav-opportunities`) — Briefcase icon. Browse and apply to open opportunities (managers can also create/manage them).
  6. **My Applications** (`#nav-applications`) — Clipboard icon. Track submitted applications, rounds, feedback, assessments, and interviews.
  7. **Selection Center** (`#nav-selection`) — Trophy icon. **Visible to Secretary and Event lead only.**
  8. **Email Center** (`#nav-emails`) — Envelope icon. **Visible to Secretary and Event lead only.**
  9. **Activity** (`#nav-activity`) — Pulse/activity line icon. Opens the club-wide audit trail.
- **EVENTS section** (lower-middle left sidebar, `#event-list`):
  - Heading `EVENTS` with a **`+` button** (`#new-event`, tooltip `New event`, **Secretary and Event lead only**).
  - Clickable list of events with each event's title and date.
- **Account bar** (bottom-left corner of left sidebar):
  - **Profile button** (`#profile-btn`): Shows your avatar, name, and role. Click to open the **Account profile** modal (`Edit Application Profile`, `My Event Registrations`, `Email Preferences`).
  - **Sign out** button (`#sign-out`): Ends your session and returns to the Sign in screen.
- **Floating Help Assistant button** (bottom-right corner of authenticated workspace): Circular purple **`?`** button labeled **"Open Club Desk Assistant"**. Click it anytime to open the **Club Desk Assistant** drawer.

---

## A. Landing Page and Authentication

- **Parent screen:** Public Landing Page (`#landing`) and Authentication Screen (`#login`).
- **Allowed roles:** Anyone (signed out).
- **Exact locations & labels:**
  - Sticky top navigation bar on Landing Page: **Club Desk** brand (upper-left), anchor links `Home`, `Features`, `Opportunities`, `About`, `Contact` (center), and **`Login`** (`#landing-login-btn`) + **`Get Started`** (`#landing-start-btn`) buttons (upper-right).
  - Hero section buttons: **`Explore Opportunities`** (`#hero-explore-btn`) and **`Get Started`** (`#hero-start-btn`).
  - Opportunities Preview section: Displays up to 3 open opportunities and a **`Sign in to Browse & Apply`** button (`#preview-apply-btn`).
  - Final CTA section: **`Get Started`** (`#cta-start-btn`) and **`Sign In`** (`#cta-login-btn`).
  - Auth Screen left panel: **`← Back to Home`** button (`#back-to-landing`).
  - Auth Screen right panel tabs: **`Sign in`** (`#tab-signin`) and **`Student sign up`** (`#tab-register`).

### How to Sign In
1. On the Landing Page, click **Login** in the upper-right corner.
2. In the right-hand card, make sure the **Sign in** tab is selected.
3. Enter your **Email** and **Password**.
4. Click **Sign in** (purple button).
5. Optional for testing: under **Try a demo account**, click **Secretary**, **Event lead**, or **Team member** to auto-fill and sign in with a demo account.

### How to Create a Student Account
1. On the Landing Page, click **Get Started** in the upper-right corner (or switch to the **Student sign up** tab on the Sign in screen).
2. Enter your **Full name**, **Email**, and **Password** (6–128 characters).
3. Optionally enter **College**, **Department**, and **Year / Semester**.
4. Click **Create Student Account**.

### How to Sign Out
1. Look at the **bottom-left corner** of the left sidebar.
2. Click the **Sign out** button next to your profile.

---

## B. Dashboard

- **Exact label & icon:** **Dashboard** (`#nav-dashboard`, 4-rectangle grid icon) in the **left sidebar**.
- **Allowed roles:** All signed-in users (the **Recruitment & selection overview** panel is visible to **Secretary** and **Event lead** only).
- **Breadcrumb:** `Workspace / Dashboard` (upper-left of main content area).
- **Quick actions** (upper-right of Dashboard header): **`Explore Opportunities`** (`#dash-open-opps`) and **`Browse events`** (`#dash-view-events`).
- **6 clickable metric cards** (top of main content area, `#dash-metrics`):
  - **Completion** (shows readiness % and progress bar: approved active tasks / total active tasks).
  - **Open** (tasks not yet submitted).
  - **Awaiting review** (pending manager approval).
  - **Blocked** (tasks needing attention).
  - **Approved** (completed active tasks).
  - **Overdue** (past due & unapproved).
  - Clicking any card opens the **Filtered tasks** panel below; click **Clear filter** (`#dash-clear-filter`) to hide it.
- **Panels in the main content area:**
  - **Recruitment & selection overview** (`#dash-organizer-panel`, managers only): Shows Active opportunities, Total applicants, Pending evaluations, Upcoming rounds, and **`Open Selection Center`** link button.
  - **Open opportunities** (`#dash-new-opps-list`) with **`Opportunity Hub`** shortcut button.
  - **My application summary** (`#dash-my-apps-list`) with **`My Applications`** shortcut button.
  - **Upcoming events** (`#dash-event-cards`): Clickable event cards (also notes how many archived tasks are excluded).
  - **Event readiness & progress** table (`#dash-events`): Event, Total, Approved, Open, Blocked, Submitted, Completion.
  - Four attention lists: **Blocked tasks needing attention**, **Pending approvals**, **Overdue active tasks**, and **Upcoming task deadlines**.
  - **Recent activity** timeline (`#dash-activity-list`) with **`View all`** button (opens the **Activity** page).
  - **Team workload** table (`#dash-workload`) with **`Team directory`** button (opens **Team Management**).

### Where to See My Activity and Club Overview
1. Click **Dashboard** (4-rectangle grid icon) in the **left sidebar**.
2. Scroll down to **Recent activity** in the main content area to see the latest 8 updates.
3. Click **View all** at the top-right of the Recent activity card—or click **Activity** (pulse line icon) in the **left sidebar**—to open the full **Club Activity** audit trail.
4. To view activity for a single event only, open that event and click the **Activity** tab inside the Event Board.

---

## C. Events Gallery & Finding the Events Tab

- **Exact label & icon:** **Events** (`#nav-events`, calendar icon) in the **left sidebar**.
- **Also available:** The **`EVENTS`** list directly beneath the main navigation links in the **left sidebar** lets you jump straight into any event.
- **Allowed roles:** All signed-in users.
- **Screen contents:** Displays event cards (`#events-gallery`) with cover photo, status pill (`In planning`, `Ready`, or `Cancelled`), event date, title, goal, active/approved/review/blocked counts, and completion progress bar. Note: This is a **card gallery**, not a monthly grid calendar.

### Where is the Events Tab?
1. Sign in to Club Desk.
2. Look at the **left sidebar** on the left side of the screen.
3. Click **Events** (calendar icon), the second item in the main navigation menu.
4. You can also click any event name under the **EVENTS** heading lower in the **left sidebar** to jump straight to its board.

---

## D. Event Creation, Editing, and Cancellation

- **Allowed roles:** **Secretary** and **Event lead** only.
- **Where the buttons are located:**
  - **`+` button** (`#new-event`, tooltip `New event`): Next to the **EVENTS** heading in the **left sidebar**.
  - **`+ New event` button** (`#events-new-btn`): Upper-right corner of the **Club Events** page (after clicking **Events** in the left sidebar).
  - **`Edit event` button** (`#edit-event-btn`): Inside the Event Board hero header (right side).
  - **`Cancel event` button** (`#cancel-event-btn`, red/danger style): Inside the Event Board hero header (right side, hidden if already cancelled).

### How to Create a New Event
1. Look at the **left sidebar** and click **Events** (calendar icon)—or click the **`+`** button next to the **EVENTS** heading in the left sidebar.
2. On the Club Events page, click **`+ New event`** in the **upper-right corner**.
3. Inside the **New event** modal, fill in **Event name**, **Event date**, optional **Start time (HH:MM, optional)**, optional **Location (optional)**, optional **Participant capacity (optional)**, and **Event goal**.
4. Click **Create event** at the bottom-right of the modal.

### How to Edit an Event
1. Open the event from the **Events** page or the **EVENTS** list in the **left sidebar**.
2. In the event hero header (top of the main content area, right side), click **Edit event**.
3. Inside the **Edit event** modal, update the name, date, start time, location, capacity, or goal.
4. Click **Save event changes**. If the date, start time, or location changed for a scheduled event, registered participants and task owners are notified and automatic reminders are updated.

### How to Cancel an Event
1. Open the event from the **Events** page or the **EVENTS** list in the **left sidebar**.
2. In the event hero header, click the red **Cancel event** button.
3. Read the confirmation prompt inside the modal and click **Confirm Cancel Event**. Registered participants and assigned team members are notified, and pending reminders are stopped.

---

## E. Event Registration (and Viewing Your Own Registrations)

- **Allowed roles:** Any signed-in user can register for a scheduled event that is not full.
- **Exact button label & location:** **`Register`** (or `Register (X/Y)` when capacity is set; disabled as `Event Full` or `Cancelled`) inside the **Event Board hero header** (right side, purple primary button `#register-event-btn`).
- **Note on public registration:** Although backend API routes exist for public registration, the public landing page UI does **not** display an event registration form. You must sign in first and open the event inside the workspace.

### How to Register for an Event
1. Click **Events** (calendar icon) in the **left sidebar**.
2. Click the event card you want to join (or select it under **EVENTS** in the left sidebar).
3. In the event hero header (upper-right area of the event banner), click **Register** (purple button).
4. Inside the **Register for [Event Name]** modal, verify or enter your **Full name** and **Email address**.
5. Click **Confirm Registration**. A confirmation email and automatic reminders (3 days, 1 day, and 2 hours before the event) are queued (logged safely in Console Dry-Run mode when `EMAIL_DRY_RUN=true`).

### How to View or Cancel Your Event Registrations
1. Click your **profile button** (`#profile-btn`, avatar + name + role) in the **bottom-left corner** of the left sidebar.
2. In the **Account profile** modal, click **My Event Registrations**.
3. View your registered and cancelled events. Click **Cancel** (red button) next to any active registration to cancel it and stop pending reminders.

---

## F. Event Participants (Registrations Tab)

- **Exact label & location:** **`Registrations`** tab (`#tab-registrations`) inside the **Event Board** tab bar (`Task board` | `Registrations` | `Team` | `Activity`), directly below the 6 event metric cards.
- **Allowed roles:** **Secretary** and **Event lead** only (hidden from Team Members and Students).
- **Contents:** Table showing Participant, Email, Registered date, Status (`registered` / `cancelled`), and Actions (**Cancel** button for active registrations). The top-right pill shows registered count and capacity (e.g., `2/50 registered (0 cancelled)`).

### How to View or Cancel Event Participants
1. Click **Events** (calendar icon) in the **left sidebar** and open an event.
2. Click the **Registrations** tab below the event's 6 metric cards.
3. Review the list of registered participants and capacity summary in the upper-right of the panel.
4. To remove a participant, click **Cancel** in the Actions column next to their row. This cancels their pending reminders.

---

## G. Task Board

- **Exact label & icon:** **Task Board** (`#nav-board`, 3-column kanban bars icon) in the **left sidebar**. Also accessible by opening any event and selecting the **Task board** tab.
- **Allowed roles:** All signed-in users (management buttons are restricted to **Secretary** and **Event lead**).
- **6 clickable event metric cards** above the tabs: `Task readiness`, `Approved`, `Open`, `Awaiting review`, `Blocked`, `Overdue`. Clicking any card filters the Task Board.
- **Event sub-tabs** (`#views`): **Task board**, **Registrations** (managers only), **Team**, **Activity**.
- **Toolbar at the top of the Tasks panel:**
  - Layout toggle: **Kanban** (`#layout-kanban`) and **Table** (`#layout-table`).
  - Search box: `Search tasks` (`#task-search`).
  - Filter dropdown (`#task-filter`): `All active statuses`, `My tasks`, `Open`, `Blocked`, `Awaiting review`, `Approved`, `Overdue`.
- **Kanban columns:** `Open`, `Blocked`, `Awaiting review`, `Approved`. Click any task card (or **Open** in Table view) to open the task detail modal.

---

## H. Task Creation, Assignment, Editing, and Archiving

- **Allowed roles:** **Secretary** and **Event lead** only.
- **Exact button labels & locations:**
  - **`+ Add task`** (`#new-task`, purple button): Inside the Event Board hero header (far right).
  - Inside any opened task modal (`.task-action-row`):
    - **`Edit Task`**: Opens the **Edit task** modal (title, description, due date, assigned member).
    - **`Assign member`** (if unassigned) / **`Reassign member`** (if already assigned): Opens quick member assignment dropdown (`Unassigned` or any club member).
    - **`Delete Task`** (red button): Opens the **Archive task** modal; clicking **Confirm delete** archives the task (preserves history while removing it from the active board).

### How to Create a Task
1. Click **Events** in the **left sidebar** and open the target event (or click **Task Board**).
2. In the event hero header (upper-right), click **`+ Add task`** (purple button).
3. Inside the **Add task** modal, fill in **Task name**, optional **Task description (optional)**, **Due date**, optional **Assign member** dropdown, and check **Essential for event day** if required.
4. Click **Create task**. If you assigned a member, a task-assignment email is queued automatically.

### How to Assign or Reassign a Task to a Member
1. Open **Task Board** (3-column bars icon) in the **left sidebar**, or click **Events** and select the event.
2. Find the task card in the Kanban columns (or switch to **Table** layout and click **Open**).
3. Click the task card to open its detail modal.
4. Click **Assign member** (if unassigned) or **Reassign member** (if already assigned).
5. Choose a member from the **Assign member** dropdown (or select `Unassigned`).
6. Click **Save assignment**. The newly assigned member is queued a notification email.

### How to Edit or Archive (Delete) a Task
1. Click the task card on the **Task Board** to open its modal.
2. To edit details: click **Edit Task**, update **Task title**, **Task description**, **Due date**, or **Assigned member**, then click **Save changes**.
3. To archive/remove: click the red **Delete Task** button, then click **Confirm delete** inside the **Archive task** modal.

---

## I. Evidence Submission and Approval

- **Who can submit evidence:** **Only the assigned task owner** (when the task is `open` or `blocked`, and not already `submitted` or `approved`).
- **Who can approve/reject evidence:** **Secretary** and **Event lead** only (when the task status is `submitted` / **Awaiting review**).
- **Note on attachments:** File uploads are **not** implemented; enter a link (e.g., Google Drive/GitHub URL) or text note in the **Evidence link or note** box.

### How to Submit Evidence
1. Open **Task Board** (3-column bars icon) in the **left sidebar**.
2. Optionally choose **My tasks** from the filter dropdown at the top-right of the **Tasks** panel.
3. Click the task card assigned to you to open its modal.
4. Click **Submit work** (or **Resubmit work** if a manager previously rejected it).
5. Type your proof link or explanation in **Evidence link or note**.
6. Click **Submit for review**. The task moves to **Awaiting review**.

### How to Approve or Reject Submitted Evidence (Managers Only)
1. Open **Task Board** (or check **Pending approvals** on the **Dashboard**).
2. Click a task in the **Awaiting review** column (or filter to `Awaiting review`).
3. Review the **Submitted evidence** section inside the task modal.
4. To approve: click the purple **Approve** button. Readiness percentage updates immediately.
5. To request changes: click the red **Reject** button, enter a **Rejection reason**, and click **Confirm rejection**. The task returns to **Open** with your feedback visible.

---

## J. Blocker Reporting and Resolution

- **Who can report a blocker:** **Only the assigned task owner**, and only while the task status is **Open** (not `blocked`, `submitted`, or `approved`).
- **Who can resolve a blocker:** **Either the assigned task owner OR a manager (`Secretary` / `Event lead`)**, when the task status is **Blocked**.

### How to Report a Blocker
1. Open **Task Board** (3-column bars icon) in the **left sidebar**.
2. Click your assigned **Open** task card to open its modal.
3. Click the red **Report blocker** button inside the modal.
4. Describe the issue in **What is blocking this task?**.
5. Click **Save blocker**. The task moves to the **Blocked** column and is highlighted on the Dashboard.

### How to Resolve a Blocker
1. Open the **Blocked** task card from the **Task Board** (or from **Blocked tasks needing attention** on the **Dashboard**).
2. Click **Resolve blocker** inside the task modal.
3. Enter how the blocker was cleared in **Resolution explanation**.
4. Click **Mark resolved**. The task returns to **Open** and keeps the full blocker history.

---

## K. Team Management

- **Exact label & icon:** **Team Management** (`#nav-team`, people/users icon) in the **left sidebar**. Also accessible via the **Team** tab inside any individual event board, or the **Team directory** button on the Dashboard.
- **Allowed roles:** All signed-in users.
- **Toolbar:** Search input (`Search members by name or responsibility`), role filter dropdown (`All roles`), and an unassigned-tasks pill (e.g., `2 unassigned active tasks`).
- **Member cards:** Show avatar (placeholder portrait with initials fallback), name, role badge, responsibility, counts for `Assigned`, `Pending`, `Blocked`, `Approved`, and a task completion bar. Clicking any card opens a modal listing that member's assigned active tasks.
- **Limitation:** Team Management is **read-only**—there is no UI to create club accounts, edit member roles, or remove members here.

### How to View a Member's Workload and Assigned Tasks
1. Click **Team Management** (people/users icon) in the **left sidebar**.
2. Use the search box or **All roles** dropdown at the top of the page to find a member.
3. Click any member card to open a modal listing their currently assigned active tasks (click any task title inside to jump straight to it).

---

## L. Opportunity Hub

- **Exact label & icon:** **Opportunity Hub** (`#nav-opportunities`, briefcase icon) in the **left sidebar**. Also accessible via **Explore Opportunities** on the Dashboard.
- **Allowed roles:**
  - All signed-in users can browse **Open** opportunities, search/filter, view details, edit their **My Application Profile**, and apply.
  - **Secretary** and **Event lead** also see `Draft`, `Closed`, and `Completed` opportunities, applicant counts, the **`+ Create Opportunity`** button (`#opp-create-btn`), and **`Selection Center`** shortcuts.
- **Top-right buttons:** **`My Application Profile`** (`#opp-edit-profile-btn`) and **`+ Create Opportunity`** (`#opp-create-btn`, managers only).
- **Filter bar:** Search input (`#opp-search`), category dropdown (`#opp-category-filter`: Internship, Hackathon, Project Collaboration, Research, Club Recruitment, Volunteer, Technical / Cultural Team), and status dropdown (`#opp-status-filter`).

### How to Create or Manage an Opportunity (Managers Only)
1. Click **Opportunity Hub** (briefcase icon) in the **left sidebar**.
2. Click **`+ Create Opportunity`** in the **upper-right corner**.
3. Fill in **Title**, **Category**, **Opportunity type**, **Organization or club**, **Description**, optional **Required skills**, optional **Eligibility criteria**, **Application deadline**, optional **Positions (optional)**, optional **Selection process summary**, and **Initial status** (`Publish immediately (Open)` or `Save as Draft`).
4. Click **Create opportunity**.
5. To edit or change status later, click **View Details** on the opportunity card, then click **Edit**, **Publish (Open)**, **Close Applications**, **Mark Completed**, or **Manage Selection**.

### How to Save Your Application Profile
1. Open **Opportunity Hub** (click **My Application Profile** in the upper-right), **My Applications** (click **Edit Application Profile** in the upper-right), or your **profile button** in the bottom-left sidebar (click **Edit Application Profile**).
2. Fill in **College**, **Department**, **Year / Semester**, **Skills (comma-separated)**, **Experience**, **Portfolio or GitHub URL**, **Resume link (https://...)**, and **Short introduction**. (Only external links are accepted; no file upload picker exists.)
3. Click **Save profile**.

---

## M. Student Applications & Application Status

- **Exact label & icon:** **My Applications** (`#nav-applications`, clipboard icon) in the **left sidebar**. Also reachable from **My application summary** -> **My Applications** on the Dashboard.
- **Allowed roles:** All signed-in users (shows **your own** submitted applications).
- **Top-right buttons:** **`Edit Application Profile`** (`#apps-edit-profile-btn`) and **`Browse Opportunities`** (`#apps-browse-btn`).
- **What you see on each application card:**
  - Opportunity title, organization, category, applied date, current round, and published status pill (`Applied`, `Under review`, `Assessment pending`, `Assessment submitted`, `Qualified`, `Interview scheduled`, `Selected`, `Waitlisted`, `Not qualified`).
  - **Published feedback** (only shown after organizers publish results; internal notes are always private).
  - **Next round** info if configured.
  - **Round timeline** showing each round's status, deadline, feedback, **interview date/time & location/link**, your submitted assessment, and a **`Submit Assessment`** button if an assessment is currently pending.

### How to Apply for an Opportunity
1. Click **Opportunity Hub** (briefcase icon) in the **left sidebar**.
2. Use the search box or category filter to find an **Open** opportunity.
3. Click **Apply** on the card (or click **View Details**, then **Apply Now**).
4. Review your pre-filled profile fields, ensure **Skills** and **Short introduction** are filled in, and click **Submit application**.

### Where to Find My Application Status and Interview Details
1. Click **My Applications** (clipboard icon) in the **left sidebar**.
2. Find the opportunity card to see your current **published status badge**, **published feedback**, and **current/next round**.
3. Check the **round timeline** inside the card to see any **interview date, time, and location/link** or round-specific feedback.

### How to Submit a Round Assessment
1. Click **My Applications** (clipboard icon) in the **left sidebar**.
2. Find the round marked **Assessment pending** in the application card's timeline.
3. Click **Submit Assessment** on that round box.
4. Paste your link or written response into **Submission link or response**.
5. Click **Submit assessment**.

---

## N. Selection Center

- **Exact label & icon:** **Selection Center** (`#nav-selection`, trophy icon) in the **left sidebar**.
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Opportunity switcher** (upper-right corner): Dropdown (`#sel-opp-select`) to choose which opportunity you are managing.
- **Top summary:** 6 stat cards (`Total applicants`, `Under review`, `Qualified`, `Selected`, `Waitlisted`, `Not qualified`) and the **Selection pipeline** bar showing each round and whether it is `Published` or `Unpublished`.
- **Three tabs** (`.sel-tabs`):
  1. **`Applicants & Evaluations`** — Search/filter applicants, **`Export CSV`** button, and per-row **`Evaluate`** and **`Interview`** / **`Reschedule`** buttons.
  2. **`Selection Rounds (N)`** — Manage multi-round pipelines (`+ Add Round`, `Edit`, `Publish Results`).
  3. **`Team Formation`** — Build skill-based teams from qualified/selected candidates (`+ Create Team`, `+ Add Member`, `Finalize Team`).

---

## O. Recruitment Rounds

- **Parent screen:** **Selection Center** -> **`Selection Rounds (N)`** tab.
- **Allowed roles:** **Secretary** and **Event lead** only.

### How to Add or Edit a Recruitment Round
1. Click **Selection Center** (trophy icon) in the **left sidebar**.
2. Choose the opportunity from the dropdown in the **upper-right corner**.
3. Click the **Selection Rounds** tab.
4. Click **`+ Add Round`** (purple button at the top-right of the panel).
5. Enter **Round title**, optional **Description**, optional **Qualification criteria**, optional **Minimum score (0–100, optional)**, and optional **Round deadline (optional)**, then click **Add round**.
6. To update an existing round, click **Edit** next to that round and click **Save round**.

---

## P. Candidate Evaluation

- **Parent screen:** **Selection Center** -> **`Applicants & Evaluations`** tab.
- **Allowed roles:** **Secretary** and **Event lead** only.

### How to Evaluate a Candidate
1. Click **Selection Center** (trophy icon) in the **left sidebar**.
2. Select the opportunity from the dropdown in the **upper-right corner**.
3. Stay on the **Applicants & Evaluations** tab. (You can filter by search text, status, or round, or click **Export CSV**.)
4. In the candidate's row under **Actions**, click **Evaluate**.
5. Inside the **Evaluate Candidate** modal, review their profile, links, and any assessment submission.
6. Choose the **Selection round**, **Decision / Status** (`Under review`, `Request Assessment (Assessment Pending)`, `Qualified`, `Not Qualified`, `Interview Scheduled`, `Waitlisted`, or `Selected (Final)`), and optional **Score (0–100, optional)**.
7. Optionally add **Internal evaluator notes** (strictly private—never shown to the candidate) and **Candidate feedback** (shown only when published).
8. Check **Advance qualified candidate to next round** and/or **Publish result to candidate immediately** if ready.
9. Click **Save evaluation**.

---

## Q. Interview Scheduling

- **Parent screen:** **Selection Center** -> **`Applicants & Evaluations`** tab.
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Email side-effect:** Scheduling or rescheduling automatically queues an email notification to the candidate (respecting `EMAIL_DRY_RUN=true` in development).

### How to Schedule an Interview
1. Click **Selection Center** (trophy icon) in the **left sidebar**.
2. Choose the opportunity in the **upper-right** dropdown.
3. On the **Applicants & Evaluations** tab, find the candidate's row.
4. Click **Interview** in the **Actions** column (if already scheduled, the button reads **Reschedule**).
5. Inside the **Schedule Interview** modal, enter **Date and time** (e.g., `2026-12-20 4:00 PM`), **Location or meeting link**, and optional **Notes / instructions for candidate**.
6. Click **Schedule interview** (or **Save & notify candidate** when rescheduling).

---

## R. Publishing Selection Results

- **Parent screen:** **Selection Center** -> **`Selection Rounds (N)`** tab (or per-candidate inside **Evaluate**).
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Note:** There is no "Unpublish" button once a round's results are published.

### How to Publish Selection Results
1. Click **Selection Center** (trophy icon) in the **left sidebar**.
2. Select the opportunity from the dropdown in the **upper-right corner**.
3. Click the **Selection Rounds** tab.
4. Find the round labeled **Unpublished**.
5. Click **Publish Results** next to that round. Candidates with evaluated (non-pending) statuses immediately see their status and **public feedback** in **My Applications** (and status emails are queued).
   - *Shortcut for one candidate:* Inside the **Evaluate Candidate** modal, check **Publish result to candidate immediately** before clicking **Save evaluation**.

---

## S. Team Formation (Recruitment Teams)

- **Parent screen:** **Selection Center** -> **`Team Formation`** tab.
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Prerequisite:** Candidates must have status **Qualified** or **Selected** before they can be added to a recruitment team.

### How to Create and Finalize a Project Team
1. Click **Selection Center** (trophy icon) in the **left sidebar**.
2. Select the opportunity from the **upper-right** dropdown, then click the **Team Formation** tab.
3. Click **`+ Create Team`**, enter **Team name** and optional **Team description**, and click **Create team**.
4. Next to the new team (labeled `Forming`), click **`+ Add Member`**.
5. Select a **Qualified / selected candidate** and choose a **Team role** (`Frontend Developer`, `Backend Developer`, `AI/ML Developer`, `UI/UX Designer`, `Researcher`, `Team Lead`, `Operations Lead`), then click **Add to team**.
6. Once at least one member is added, click **Finalize Team** to lock the roster (`Finalized`).

---

## T. Admin Email Center Overview

- **Exact label & icon:** **Email Center** (`#nav-emails`, envelope icon) in the **left sidebar**.
- **Allowed roles:** **Secretary** and **Event lead** only (hidden from Team Members and Students).
- **Header (upper-right):** Delivery mode badge (`Console Dry-Run` when `EMAIL_DRY_RUN=true`) and **`+ New Email`** button (`#email-new-btn`, jumps to **Compose (All Audiences)**).
- **Top 4 stat cards:** `Total campaigns` (includes transactional emails), `Scheduled`, `Emails sent`, `Delivery issues`.
- **6 Email Center tabs** (`.sel-tabs`):
  1. **`Team Emails`**
  2. **`Event Participant Emails`**
  3. **`Compose (All Audiences)`**
  4. **`Scheduled Emails (N)`**
  5. **`Email History (N)`**
  6. **`Email Templates (N)`**
- **Personalization variables** (clickable chips below the message body): `{{name}}`, `{{first_name}}`, `{{email}}`, `{{role}}`, `{{event_title}}`, `{{event_day}}`, `{{opportunity_title}}`, `{{organization}}`, `{{status}}`, `{{team_name}}`.
- **Recipient picker workflow:** On any compose tab, click **Load & Select Recipients** to view the matched list in the right-hand **Recipients** card, then use checkboxes, **Select All**, or **Select None** before sending.

---

## U. Team Emails

- **Parent screen:** **Email Center** -> **`Team Emails`** tab (default tab when Email Center opens).
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Available audiences in dropdown:**
  - `Organizing Team (Club Members)` — all club members with role ≠ Student.
  - `Event Task Team (Assigned Owners)` — members assigned active tasks for a chosen event.
  - `Recruitment / Project Team` — members of a chosen recruitment team.

### How to Send Emails to Organizing-Team Members
1. Click **Email Center** (envelope icon) in the **left sidebar**.
2. Stay on the **Team Emails** tab (selected by default).
3. In the **Recipient audience** dropdown, choose **Organizing Team (Club Members)** (or **Event Task Team** / **Recruitment / Project Team**, then choose the specific event or team).
4. Optionally select a starter template from **Load template (optional)** and enter a **Reply-To email (optional)**.
5. Enter your **Subject** and **Message body** (you can click variable chips like `{{first_name}}` below the body to personalize).
6. Click **Load & Select Recipients** to review and pick specific recipients in the right panel (optional **Preview Email** to inspect a sample).
7. Click **Send Now** (or **Schedule Email** after picking a future **Schedule date & time**, or **Save Draft**), then confirm inside the modal.

---

## V. Event Participant Emails

- **Parent screen:** **Email Center** -> **`Event Participant Emails`** tab.
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Audience:** `Event Participants (Registered)` — targets active (`registered`) participants for the selected event.

### How to Send Emails to Event Participants
1. Click **Email Center** (envelope icon) in the **left sidebar**.
2. Click the **Event Participant Emails** tab.
3. In the **Event** dropdown, pick the event (shows how many participants are registered).
4. Optionally select a **Load template (optional)** template (such as `Event Participant Reminder`).
5. Enter your **Subject** and **Message body**.
6. Click **Load & Select Recipients** to inspect and select/deselect registered participants on the right.
7. Click **Send Now** (or **Schedule Email** / **Save Draft**), then confirm in the modal.
   - *Tip:* For other audiences (`Opportunity Applicants` with optional status filter, `All Registered Students`, or `Manual Email List`), click the **`Compose (All Audiences)`** tab (or **`+ New Email`** in the upper-right).

---

## W. Scheduled Emails

- **Exact label & location:** **`Scheduled Emails (N)`** tab inside **Email Center**.
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Contains two panels:**
  1. **Scheduled Campaigns & Drafts**: Lists saved drafts, scheduled bulk emails, and currently sending campaigns. Actions: **Edit**, **Send Now**, **Cancel** (for scheduled), **Delete** (for drafts). Includes a **Refresh Queue** button at top-right.
  2. **Automated Queue & Upcoming Event Reminders**: Lists pending/sending automated transactional emails (including 3-day, 1-day, and 2-hour event reminders and team reminders). Action: **Cancel** on pending items.

### Where to See and Manage Scheduled Emails
1. Click **Email Center** (envelope icon) in the **left sidebar**.
2. Click the **Scheduled Emails** tab (shows the live queue count in parentheses).
3. Review **Scheduled Campaigns & Drafts** at the top and **Automated Queue & Upcoming Event Reminders** below.
4. Click **Edit**, **Send Now**, or **Cancel** next to any item as needed.

---

## X. Email History

- **Exact label & location:** **`Email History (N)`** tab inside **Email Center**.
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Contains two panels:**
  1. **Campaign History & Delivery Logs**: Table of sent, partial, failed, and cancelled campaigns showing Subject, Audience, Mode (`Dry-Run` / `Resend`), Status, Delivery counts, and Actions (**View Logs**, **Retry Failed**, **Delete** for cancelled).
  2. **Transactional & Automated Email Log**: Filterable by **category dropdown** (`Task Assigned`, `Task Deadline Changed`, `Interview Scheduled`, `Interview Rescheduled`, `Application Status`, `Event Registration`, `Event Cancelled`, `Event Rescheduled`, `Reminder (3d/1d/2h)`, `Team Reminder (3d/1d/2h)`) and **status dropdown** (`Sent`, `Pending`, `Failed`, `Skipped`, `Cancelled`). Actions include **Retry** (failed/skipped), **Check Status** (live Resend messages only), and **Cancel** (pending).

### How to Check Email History
1. Click **Email Center** (envelope icon) in the **left sidebar**.
2. Click the **Email History** tab.
3. Under **Campaign History & Delivery Logs**, click **View Logs** on any campaign row to inspect per-recipient delivery status, errors, and timestamps.
4. Scroll down to **Transactional & Automated Email Log** and use the category or status dropdowns to check automated task, interview, application, registration, and reminder emails.

---

## Y. Email Templates

- **Exact label & location:** **`Email Templates (N)`** tab inside **Email Center**.
- **Allowed roles:** **Secretary** and **Event lead** only.
- **Starter templates seeded automatically:** `Event Prep Check-In`, `Applicant Status Update`, `General Club Announcement`, `Task Assignment Notice`, `Interview Invitation`, `Event Participant Reminder`.
- **Actions on each template:** **`Use in Compose`**, **`Preview`**, **`Edit`**, **`Delete`**.
- **Create new button:** **`+ New Template`** at the top-right of the panel.

### How to Create or Use an Email Template
1. Click **Email Center** (envelope icon) in the **left sidebar**, then click the **Email Templates** tab.
2. To use an existing template, click **Use in Compose** next to it (it switches to **Compose (All Audiences)** with Subject and Body filled in).
3. To create a new template, click **`+ New Template`**, fill in **Template name**, optional **Category**, **Subject line**, and **Message body** (variables like `{{first_name}}` are supported), then click **Create template**.

---

## Z. Account Profile, Email Preferences, and Unavailable Features

### How to Update Your Email Preferences (or Unsubscribe)
1. Click your **profile button** (`#profile-btn`, avatar + name + role) in the **bottom-left corner** of the left sidebar.
2. In the **Account profile** modal, click **Email Preferences**.
3. Toggle **Task assignment & deadline updates**, **Recruitment & interview notifications**, **Event reminders (3 days, 1 day, 2 hours)**, **General club announcements**, or **Unsubscribe from all non-essential emails**.
4. Click **Save preferences**.

### Features That Are Unavailable / Not Implemented
If a user asks about any of these, clearly state they are **not currently implemented** in Club Desk:
- **`Ask AI` Planning Assistant button inside the Event Board (`#ask-ai`):** Opening this dialog shows "Planning assistant", but submitting a question always displays: *"Couldn’t generate a suggestion. The planning assistant isn’t connected yet."* (This is separate from the floating **`?`** Club Desk Assistant.)
- **Public event registration form on the landing page:** Not shown on the landing page UI. Users must sign in and click **Register** on the event page.
- **Monthly calendar grid view:** The **Events** tab displays event cards, not a calendar grid.
- **Waitlist UI for full events:** Full events disable the Register button (`Event Full`); there is no UI to join a waitlist or promote waitlisted participants.
- **Editing/adding/deleting club members or roles in Team Management:** Team Management is read-only. Only Student self-registration exists.
- **Unpublishing selection round results:** Once a round is published, there is no unpublish button.
- **Password reset / Forgot Password:** No password reset screen or email flow exists.
- **File uploads (resumes, PDFs, screenshots):** Only text notes and URLs (`http://` / `https://`) are supported.

---

## Verification Record

- **Source files inspected:**
  - `public/index.html`
  - `public/app.js`
  - `public/emails.js`
  - `public/opportunities.js`
  - `public/style.css`
  - `src/server.mjs`
  - `src/auth.mjs`
  - `src/planner.mjs`
  - `src/opportunities.mjs`
  - `src/emails.mjs`
  - `src/registrations.mjs`
  - `src/notifications.mjs`
  - `src/mailer.mjs`
  - `src/store.mjs`
- **Screens verified:** Landing Page (`#landing`), Sign in / Student sign up (`#login`), Dashboard (`#dashboard-view`), Events Gallery (`#events-view`), Event Board (`#event-board` — Task board, Registrations, Team, Activity), Team Management (`#team-view`), Opportunity Hub (`#opportunities-view`), My Applications (`#applications-view`), Selection Center (`#selection-view` — Applicants & Evaluations, Selection Rounds, Team Formation), Email Center (`#emails-view` — Team Emails, Event Participant Emails, Compose (All Audiences), Scheduled Emails, Email History, Email Templates), Club Activity (`#activity-view`), and Account Profile modals (Application Profile, My Event Registrations, Email Preferences).
- **Workflows verified:** Sign in, student registration, sign out, event CRUD & cancellation, event registration & self-cancellation, participant list & cancellation, task CRUD/assignment/archiving, evidence submission & review/approval/rejection, blocker reporting & resolution, opportunity creation/editing/status changes, student profile & applications, assessment submission, round creation/editing/publishing, candidate evaluation, interview scheduling/rescheduling, team formation & finalization, campaign email compose/preview/schedule/send/cancel/retry, transactional email history/filtering/retry/cancel, templates CRUD, and email preferences.
- **Role-specific restrictions verified:** `manages(actor)` checks `['Secretary', 'Event lead'].includes(actor.role)` for event management, task management/review, event registrations tab, Selection Center, and Email Center. Evidence submission and blocker reporting require `task.owner_id === actor.id`.
- **Unavailable features explicitly documented:** Event Board `Ask AI` planning assistant, landing page event registration UI, monthly calendar grid, event waitlist UI, Team Management member CRUD, unpublishing rounds, password reset, and file uploads.
- **Remaining uncertainties:** None for implemented UI workflows; email delivery mode defaults to `Console Dry-Run` (`EMAIL_DRY_RUN=true`) so real outbound email delivery is intentionally disabled in development.

