import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const dataDirectory = new URL('../data/', import.meta.url)
mkdirSync(dataDirectory, { recursive: true })
const databasePath = process.env.CLUB_DB || fileURLToPath(new URL('club.sqlite', dataDirectory))
export const db = new DatabaseSync(databasePath)
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, goal TEXT NOT NULL, day TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, responsibility TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id),
    title TEXT NOT NULL, owner_id TEXT REFERENCES people(id), due TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('open','blocked','submitted','approved')),
    essential INTEGER NOT NULL CHECK(essential IN (0,1)), note TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '', archived_at TEXT DEFAULT NULL,
    review_status TEXT DEFAULT NULL, review_note TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT REFERENCES people(id) DEFAULT NULL, reviewed_at TEXT DEFAULT NULL
  );
  CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id),
    member_id TEXT NOT NULL REFERENCES people(id), action TEXT NOT NULL,
    note TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS blockers (
    id INTEGER PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id),
    description TEXT NOT NULL,
    reported_by TEXT NOT NULL REFERENCES people(id),
    reported_at TEXT NOT NULL,
    resolution TEXT NOT NULL DEFAULT '',
    resolved_by TEXT REFERENCES people(id) DEFAULT NULL,
    resolved_at TEXT DEFAULT NULL
  );
  CREATE TABLE IF NOT EXISTS student_profiles (
    person_id TEXT PRIMARY KEY REFERENCES people(id),
    college TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    year_semester TEXT NOT NULL DEFAULT '',
    skills TEXT NOT NULL DEFAULT '',
    experience TEXT NOT NULL DEFAULT '',
    portfolio_url TEXT NOT NULL DEFAULT '',
    resume_url TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS opportunities (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    opportunity_type TEXT NOT NULL,
    organization TEXT NOT NULL,
    required_skills TEXT NOT NULL DEFAULT '',
    eligibility TEXT NOT NULL DEFAULT '',
    deadline TEXT NOT NULL,
    positions INTEGER DEFAULT NULL,
    selection_process TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK(status IN ('draft','open','closed','completed')) DEFAULT 'draft',
    created_by TEXT NOT NULL REFERENCES people(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS selection_rounds (
    id TEXT PRIMARY KEY,
    opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
    round_order INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    criteria TEXT NOT NULL DEFAULT '',
    min_score INTEGER DEFAULT NULL,
    deadline TEXT NOT NULL DEFAULT '',
    results_published INTEGER NOT NULL CHECK(results_published IN (0,1)) DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS opportunity_applications (
    id TEXT PRIMARY KEY,
    opportunity_id TEXT NOT NULL REFERENCES opportunities(id),
    applicant_id TEXT NOT NULL REFERENCES people(id),
    snapshot_name TEXT NOT NULL,
    snapshot_email TEXT NOT NULL,
    college TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    year_semester TEXT NOT NULL DEFAULT '',
    skills TEXT NOT NULL DEFAULT '',
    experience TEXT NOT NULL DEFAULT '',
    portfolio_url TEXT NOT NULL DEFAULT '',
    resume_url TEXT NOT NULL DEFAULT '',
    intro TEXT NOT NULL DEFAULT '',
    current_round_id TEXT REFERENCES selection_rounds(id) DEFAULT NULL,
    status TEXT NOT NULL CHECK(status IN ('applied','under_review','qualified','not_qualified','assessment_pending','assessment_submitted','interview_scheduled','selected','waitlisted')) DEFAULT 'applied',
    published_status TEXT NOT NULL DEFAULT 'applied',
    published_feedback TEXT NOT NULL DEFAULT '',
    final_published INTEGER NOT NULL CHECK(final_published IN (0,1)) DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(opportunity_id, applicant_id)
  );
  CREATE TABLE IF NOT EXISTS candidate_round_results (
    id INTEGER PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES opportunity_applications(id),
    round_id TEXT NOT NULL REFERENCES selection_rounds(id),
    status TEXT NOT NULL CHECK(status IN ('pending','under_review','qualified','not_qualified','assessment_pending','assessment_submitted','interview_scheduled','selected','waitlisted')) DEFAULT 'pending',
    score INTEGER DEFAULT NULL,
    candidate_submission TEXT NOT NULL DEFAULT '',
    submitted_at TEXT DEFAULT NULL,
    internal_notes TEXT NOT NULL DEFAULT '',
    public_feedback TEXT NOT NULL DEFAULT '',
    evaluated_by TEXT REFERENCES people(id) DEFAULT NULL,
    evaluated_at TEXT DEFAULT NULL,
    UNIQUE(application_id, round_id)
  );
  CREATE TABLE IF NOT EXISTS interviews (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES opportunity_applications(id),
    round_id TEXT REFERENCES selection_rounds(id) DEFAULT NULL,
    scheduled_for TEXT NOT NULL,
    location_or_link TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    scheduled_by TEXT NOT NULL REFERENCES people(id),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recruitment_teams (
    id TEXT PRIMARY KEY,
    opportunity_id TEXT REFERENCES opportunities(id) DEFAULT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    finalized INTEGER NOT NULL CHECK(finalized IN (0,1)) DEFAULT 0,
    created_by TEXT NOT NULL REFERENCES people(id),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recruitment_team_members (
    id INTEGER PRIMARY KEY,
    team_id TEXT NOT NULL REFERENCES recruitment_teams(id),
    application_id TEXT REFERENCES opportunity_applications(id) DEFAULT NULL,
    person_id TEXT NOT NULL REFERENCES people(id),
    team_role TEXT NOT NULL,
    added_by TEXT NOT NULL REFERENCES people(id),
    created_at TEXT NOT NULL,
    UNIQUE(team_id, person_id)
  );
  CREATE TABLE IF NOT EXISTS opportunity_activity (
    id INTEGER PRIMARY KEY,
    opportunity_id TEXT REFERENCES opportunities(id) DEFAULT NULL,
    actor_id TEXT NOT NULL REFERENCES people(id),
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS email_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES people(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS email_campaigns (
    id TEXT PRIMARY KEY,
    created_by TEXT NOT NULL REFERENCES people(id),
    audience_type TEXT NOT NULL CHECK(audience_type IN (
      'organizing_team','event_team','opportunity_applicants','recruitment_team','all_students','manual'
    )),
    audience_ref_id TEXT DEFAULT NULL,
    audience_filter TEXT NOT NULL DEFAULT '',
    audience_label TEXT NOT NULL DEFAULT '',
    reply_to TEXT NOT NULL DEFAULT '',
    template_id TEXT REFERENCES email_templates(id) ON DELETE SET NULL DEFAULT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    manual_recipients TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'console',
    status TEXT NOT NULL CHECK(status IN ('draft','scheduled','sending','sent','partial','failed','cancelled')) DEFAULT 'draft',
    scheduled_for TEXT DEFAULT NULL,
    sent_at TEXT DEFAULT NULL,
    recipient_count INTEGER NOT NULL DEFAULT 0,
    sent_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS email_recipients (
    id INTEGER PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES email_campaigns(id) ON DELETE CASCADE,
    person_id TEXT REFERENCES people(id) DEFAULT NULL,
    name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL,
    rendered_subject TEXT NOT NULL DEFAULT '',
    rendered_body TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK(status IN ('pending','sent','failed','skipped')) DEFAULT 'pending',
    provider_message_id TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    sent_at TEXT DEFAULT NULL,
    UNIQUE(campaign_id, email)
  );
  CREATE INDEX IF NOT EXISTS tasks_by_event ON tasks(event_id);
  CREATE INDEX IF NOT EXISTS activity_by_task ON activity(task_id);
  CREATE INDEX IF NOT EXISTS blockers_by_task ON blockers(task_id);
  CREATE INDEX IF NOT EXISTS rounds_by_opportunity ON selection_rounds(opportunity_id);
  CREATE INDEX IF NOT EXISTS apps_by_opportunity ON opportunity_applications(opportunity_id);
  CREATE INDEX IF NOT EXISTS apps_by_applicant ON opportunity_applications(applicant_id);
  CREATE INDEX IF NOT EXISTS results_by_app ON candidate_round_results(application_id);
  CREATE INDEX IF NOT EXISTS interviews_by_app ON interviews(application_id);
  CREATE INDEX IF NOT EXISTS team_members_by_team ON recruitment_team_members(team_id);
  CREATE INDEX IF NOT EXISTS email_campaigns_by_status ON email_campaigns(status, scheduled_for);
  CREATE INDEX IF NOT EXISTS email_recipients_by_campaign ON email_recipients(campaign_id);
`)

const taskColumns = db.prepare('PRAGMA table_info(tasks)').all()
if (!taskColumns.some(column => column.name === 'description')) {
  db.exec("ALTER TABLE tasks ADD COLUMN description TEXT NOT NULL DEFAULT ''")
}
if (!taskColumns.some(column => column.name === 'archived_at')) {
  db.exec('ALTER TABLE tasks ADD COLUMN archived_at TEXT DEFAULT NULL')
}
if (!taskColumns.some(column => column.name === 'review_status')) {
  db.exec('ALTER TABLE tasks ADD COLUMN review_status TEXT DEFAULT NULL')
}
if (!taskColumns.some(column => column.name === 'review_note')) {
  db.exec("ALTER TABLE tasks ADD COLUMN review_note TEXT NOT NULL DEFAULT ''")
}
if (!taskColumns.some(column => column.name === 'reviewed_by')) {
  db.exec('ALTER TABLE tasks ADD COLUMN reviewed_by TEXT REFERENCES people(id) DEFAULT NULL')
}
if (!taskColumns.some(column => column.name === 'reviewed_at')) {
  db.exec('ALTER TABLE tasks ADD COLUMN reviewed_at TEXT DEFAULT NULL')
}

export function transaction(work) {
  db.exec('BEGIN')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

if (!db.prepare('SELECT 1 FROM events LIMIT 1').get()) {
  const fixture = process.env.CLUB_FIXTURE || new URL('../fixtures/club.json', import.meta.url)
  const { people, events } = JSON.parse(readFileSync(fixture, 'utf8'))
  const insertEvent = db.prepare('INSERT INTO events VALUES (?,?,?,?)')
  const insertPerson = db.prepare('INSERT INTO people VALUES (?,?,?,?)')
  const insertTask = db.prepare('INSERT INTO tasks (id, event_id, title, owner_id, due, status, essential, note, description) VALUES (?,?,?,?,?,?,?,?,?)')
  const insertActivity = db.prepare('INSERT INTO activity (task_id, member_id, action, note, created_at) VALUES (?,?,?,?,?)')
  transaction(() => {
    for (const person of people) {
      insertPerson.run(person.id, person.name, person.role, person.responsibility)
    }
    for (const event of events) {
      insertEvent.run(event.id, event.title, event.goal, event.day)
      for (const task of event.tasks) {
        insertTask.run(task.id, event.id, task.title, task.ownerId, task.due, task.status, Number(task.essential), task.note, task.description || '')
        if (task.ownerId && task.note) {
          const recordedAt = task.id === 'build-day-01' ? '2026-12-16T18:45:00.000Z' : '2026-12-16T10:00:00+05:30'
          insertActivity.run(task.id, task.ownerId, 'imported', task.note, recordedAt)
        }
      }
    }
  })
}

// Older copies of the board had a lead but no secretary account.
db.prepare("INSERT OR IGNORE INTO people VALUES ('riya', 'Riya', 'Secretary', 'Coordinates the club calendar and follows up on decisions.')").run()

// Backfill pre-existing blocked tasks into the blockers history table safely without altering tasks.note.
const openBlockedTasks = db.prepare(`
  SELECT tasks.id, tasks.owner_id, tasks.note
  FROM tasks
  WHERE tasks.status = 'blocked'
    AND NOT EXISTS (SELECT 1 FROM blockers WHERE blockers.task_id = tasks.id AND blockers.resolved_at IS NULL)
`).all()
if (openBlockedTasks.length) {
  const latestBlockerLog = db.prepare(
    "SELECT member_id, note, created_at FROM activity WHERE task_id = ? AND action IN ('blocked', 'imported') ORDER BY id DESC LIMIT 1"
  )
  const fallbackPerson = db.prepare('SELECT id FROM people LIMIT 1').get()
  const insertBlocker = db.prepare(
    'INSERT INTO blockers (task_id, description, reported_by, reported_at) VALUES (?, ?, ?, ?)'
  )
  transaction(() => {
    for (const task of openBlockedTasks) {
      const logEntry = latestBlockerLog.get(task.id)
      const reporter = logEntry?.member_id || task.owner_id || fallbackPerson?.id
      const description = (task.note || logEntry?.note || 'Blocker reported').trim()
      const reportedAt = logEntry?.created_at || new Date().toISOString()
      if (reporter) insertBlocker.run(task.id, description, reporter, reportedAt)
    }
  })
}

// Seed reusable starter email templates only when the templates table is empty.
if (!db.prepare('SELECT 1 FROM email_templates LIMIT 1').get()) {
  const defaultCreator = db.prepare("SELECT id FROM people WHERE role IN ('Secretary', 'Event lead') ORDER BY CASE role WHEN 'Secretary' THEN 0 ELSE 1 END LIMIT 1").get()
    || db.prepare('SELECT id FROM people LIMIT 1').get()
  if (defaultCreator) {
    const now = new Date().toISOString()
    const insertTpl = db.prepare(
      'INSERT INTO email_templates (id, name, category, subject, body, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    const starterTemplates = [
      [
        'tpl-event-checkin',
        'Event Prep Check-In',
        'Events',
        'Quick check-in: {{event_title}} ({{event_day}})',
        'Hi {{first_name}},\n\nAs we get closer to {{event_title}} on {{event_day}}, please review your assigned tasks on Club Desk and submit updates or flag any blockers early.\n\nThank you for helping everything run smoothly!\n\n— Club Desk Organizing Team'
      ],
      [
        'tpl-applicant-update',
        'Applicant Status Update',
        'Selection',
        'Update on your application for {{opportunity_title}}',
        'Hi {{first_name}},\n\nThank you for applying to {{opportunity_title}} ({{organization}}).\n\nYour current application status is: {{status}}.\n\nPlease sign in to Club Desk -> My Applications for full details and next steps.\n\nBest regards,\nClub Desk Team'
      ],
      [
        'tpl-team-announcement',
        'General Club Announcement',
        'General',
        'Club Desk Announcement',
        'Hi {{first_name}},\n\nWe wanted to share an important update with you from Campus Circle.\n\n[Write your announcement here]\n\nIf you have any questions, simply reply to this email.\n\nBest,\nClub Desk Team'
      ]
    ]
    transaction(() => {
      for (const [id, name, category, subject, body] of starterTemplates) {
        insertTpl.run(id, name, category, subject, body, defaultCreator.id, now, now)
      }
    })
  }
}
