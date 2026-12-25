import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

// Isolate test database in memory and keep dry-run enforced.
process.env.CLUB_DB = ':memory:'
process.env.NODE_ENV = 'development'
process.env.EMAIL_DRY_RUN = 'true'
process.env.EMAIL_DISABLE_AUTO_FLUSH = 'true'
process.env.APP_BASE_URL = 'http://127.0.0.1:3000'
process.env.EVENT_TIMEZONE_OFFSET = '+05:30'
delete process.env.RESEND_API_KEY

const { db } = await import('../src/store.mjs')
await import('../src/auth.mjs')
const {
  buildHtmlEmail,
  getMailerStatus,
  isValidEmail,
  sanitizeHeader,
  sendSingleEmail,
  verifyResendWebhookSignature
} = await import('../src/mailer.mjs')
const {
  assignTask,
  cancelEvent,
  createEvent,
  createTask,
  editEvent,
  editTask
} = await import('../src/planner.mjs')
const {
  applyToOpportunity,
  createOpportunity,
  evaluateCandidate,
  publishRoundResults,
  rescheduleInterview,
  scheduleInterview,
  addRound
} = await import('../src/opportunities.mjs')
const {
  cancelEventRegistration,
  listEventRegistrations,
  registerForEvent
} = await import('../src/registrations.mjs')
const {
  applyResendWebhookEvent,
  computeRetryDelayMs,
  enqueueTransactionalEmail,
  processTransactionalQueue,
  syncEventReminders,
  unsubscribeByToken,
  updatePreferencesForEmail,
  getOrCreatePreferences
} = await import('../src/notifications.mjs')
const {
  cancelCampaign,
  createOrSendCampaign,
  listCampaigns,
  listTransactionalEmails,
  previewAudience,
  renderEmailPreview
} = await import('../src/emails.mjs')

const admin = { id: 'riya', name: 'Riya', role: 'Secretary', email: 'riya@club.test' }
const member = { id: 'aditi', name: 'Aditi', role: 'Operations', email: 'aditi@club.test' }
const student = { id: 'stu-test1', name: 'Aarav', role: 'Student', email: 'aarav@college.edu' }

// Ensure test accounts exist cleanly in memory DB
db.prepare("INSERT OR IGNORE INTO people (id, name, role, responsibility) VALUES (?, ?, ?, ?)").run(
  student.id, student.name, student.role, 'Student tester'
)
db.prepare("INSERT OR IGNORE INTO accounts (person_id, email, salt, password_hash) VALUES (?, ?, ?, ?)").run(
  'riya', 'riya@club.test', 'salt', 'hash'
)
db.prepare("INSERT OR IGNORE INTO accounts (person_id, email, salt, password_hash) VALUES (?, ?, ?, ?)").run(
  'aditi', 'aditi@club.test', 'salt', 'hash'
)
db.prepare("INSERT OR IGNORE INTO accounts (person_id, email, salt, password_hash) VALUES (?, ?, ?, ?)").run(
  student.id, student.email, 'salt', 'hash'
)

function futureDay(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000)
  return d.toISOString().slice(0, 10)
}

test('mailer defaults to dry-run in development and never leaks missing API key', async () => {
  const status = getMailerStatus()
  assert.equal(status.dryRun, true)
  assert.equal(status.provider, 'console')
  assert.equal(status.realDeliveryReady, false)
  assert.equal('apiKey' in status, false)

  const res = await sendSingleEmail({
    to: 'student@college.edu',
    toName: 'Student',
    subject: 'Dry-run test\r\nInjected: header',
    text: 'Hello <script>alert(1)</script>'
  })
  assert.equal(res.status, 'sent')
  assert.equal(res.provider, 'console')
  assert.equal(res.deliveryStatus, 'dry_run')
  assert.ok(res.messageId.startsWith('dryrun-'))
})

test('mailer validates email addresses and sanitizes headers and HTML', async () => {
  assert.equal(isValidEmail('valid@college.edu'), true)
  assert.equal(isValidEmail('bad email@college.edu'), false)
  assert.equal(isValidEmail('no-domain@'), false)
  assert.equal(sanitizeHeader('Hello\r\nBcc:evil@x.com'), 'Hello Bcc:evil@x.com')

  const html = buildHtmlEmail('Test <img src=x onerror=alert(1)>', 'Body <b>raw</b>', {
    ctaUrl: 'javascript:alert(1)'
  })
  assert.equal(html.includes('<script>'), false)
  assert.equal(html.includes('javascript:alert(1)'), false)
  assert.equal(html.includes('&lt;b&gt;raw&lt;/b&gt;'), true)
})

test('resend mode fails safely without fabricating delivery when API key missing', async () => {
  process.env.EMAIL_DRY_RUN = 'false'
  process.env.EMAIL_PROVIDER = 'resend'
  try {
    const status = getMailerStatus()
    assert.equal(status.dryRun, false)
    assert.equal(status.realDeliveryReady, false)
    const res = await sendSingleEmail({
      to: 'real@college.edu',
      subject: 'Should fail safely',
      text: 'No key present'
    })
    assert.equal(res.status, 'failed')
    assert.equal(res.retryable, false)
  } finally {
    process.env.EMAIL_DRY_RUN = 'true'
    delete process.env.EMAIL_PROVIDER
  }
})

test('webhook signature verification validates HMAC-SHA256 properly', () => {
  const secretRaw = Buffer.from('test-webhook-secret-key').toString('base64')
  const secret = 'whsec_' + secretRaw
  const body = JSON.stringify({ type: 'email.delivered', data: { email_id: 're_123' } })
  const ts = String(Math.floor(Date.now() / 1000))
  const id = 'msg_001'
  const sig = createHmac('sha256', Buffer.from(secretRaw, 'base64'))
    .update(`${id}.${ts}.${body}`)
    .digest('base64')

  assert.equal(verifyResendWebhookSignature(body, {
    'svix-id': id,
    'svix-timestamp': ts,
    'svix-signature': `v1,${sig}`
  }, secret), true)

  assert.equal(verifyResendWebhookSignature(body, {
    'svix-id': id,
    'svix-timestamp': ts,
    'svix-signature': 'v1,invalid-signature'
  }, secret), false)
})

test('task assignment and deadline change trigger emails without duplicates', () => {
  const ev = createEvent(admin, {
    title: 'Task Mail Event',
    goal: 'Test task notifications',
    day: futureDay(10),
    startTime: '14:00',
    location: 'Hall A',
    capacity: 5
  }).event

  const created = createTask(ev.id, admin, {
    title: 'Book projector',
    description: 'Reserve HD projector from AV desk',
    due: futureDay(5),
    essential: true,
    ownerId: 'aditi'
  })
  const task = created.tasks.find(t => t.title === 'Book projector')
  assert.ok(task)

  const assignRows = db.prepare(
    "SELECT * FROM transactional_emails WHERE reference_type = 'task' AND reference_id = ? AND category = 'task_assigned'"
  ).all(task.id)
  assert.equal(assignRows.length, 1)
  assert.ok(assignRows[0].text_body.includes('Reserve HD projector'))
  assert.ok(assignRows[0].text_body.includes('Task Mail Event'))
  assert.ok(assignRows[0].text_body.includes('task=' + task.id))

  // Re-assigning the SAME owner should not create a duplicate notification.
  assignTask(task.id, admin, { ownerId: 'aditi' })
  assert.equal(db.prepare(
    "SELECT count(*) AS c FROM transactional_emails WHERE reference_id = ? AND category = 'task_assigned'"
  ).get(task.id).c, 1)

  // Changing deadline sends deadline_changed email.
  const newDue = futureDay(7)
  editTask(task.id, admin, {
    title: task.title,
    description: task.description,
    due: newDue,
    ownerId: 'aditi'
  })
  const dueRows = db.prepare(
    "SELECT * FROM transactional_emails WHERE reference_id = ? AND category = 'task_deadline_changed'"
  ).all(task.id)
  assert.equal(dueRows.length, 1)
  assert.ok(dueRows[0].text_body.includes('Previous deadline'))
})

test('interview scheduling, rescheduling, and selection result emails protect internal notes', () => {
  const oppRes = createOpportunity(admin, {
    title: 'Core Tech Recruitment',
    description: 'Join the club engineering squad.',
    category: 'Club Recruitment',
    opportunityType: 'Team Opening',
    organization: 'Campus Circle',
    deadline: futureDay(12),
    status: 'open'
  })
  const oppId = oppRes.opportunity.id
  addRound(oppId, admin, { title: 'Screening', description: 'Profile review', deadline: futureDay(14) })

  const appRes = applyToOpportunity(oppId, student, {
    skills: 'JavaScript, SQL',
    intro: 'Excited to contribute!'
  })
  const appId = appRes.applicationId

  // Application confirmation email queued
  assert.equal(db.prepare(
    "SELECT count(*) AS c FROM transactional_emails WHERE reference_type = 'application' AND reference_id = ? AND category = 'application_status'"
  ).get(appId).c, 1)

  // Private (unpublished) evaluation MUST NOT email internal notes or unpublished decision
  evaluateCandidate(appId, admin, {
    status: 'qualified',
    score: 88,
    internalNotes: 'SECRET_INTERNAL_NOTE',
    publicFeedback: 'Great portfolio!',
    publishResult: false
  })
  const unpublished = db.prepare("SELECT * FROM transactional_emails WHERE reference_id = ? AND subject LIKE '%Qualified%'").all(appId)
  assert.equal(unpublished.length, 0)

  // Publishing round sends email with public feedback only, never internal notes
  const round = db.prepare('SELECT id FROM selection_rounds WHERE opportunity_id = ?').get(oppId)
  publishRoundResults(round.id, admin)
  const published = db.prepare("SELECT * FROM transactional_emails WHERE reference_id = ? AND subject LIKE '%Qualified%'").all(appId)
  assert.equal(published.length, 1)
  assert.ok(published[0].text_body.includes('Great portfolio!'))
  assert.equal(published[0].text_body.includes('SECRET_INTERNAL_NOTE'), false)

  // Schedule interview
  const sel = scheduleInterview(appId, admin, {
    scheduledFor: '2027-01-10 4:00 PM',
    locationOrLink: 'https://meet.example.com/club',
    notes: 'Bring your laptop.'
  })
  const iv = sel.applicants.find(a => a.id === appId).interviews[0]
  assert.ok(iv)
  const schedEmails = db.prepare("SELECT * FROM transactional_emails WHERE reference_id = ? AND category = 'interview_scheduled'").all(iv.id)
  assert.equal(schedEmails.length, 1)
  assert.ok(schedEmails[0].text_body.includes('https://meet.example.com/club'))

  // Reschedule interview
  rescheduleInterview(iv.id, admin, {
    scheduledFor: '2027-01-12 5:30 PM',
    locationOrLink: 'Room 204',
    notes: 'Updated venue.'
  })
  const reschedEmails = db.prepare("SELECT * FROM transactional_emails WHERE reference_id = ? AND category = 'interview_rescheduled'").all(iv.id)
  assert.equal(reschedEmails.length, 1)
  assert.ok(reschedEmails[0].text_body.includes('2027-01-10 4:00 PM'))
  assert.ok(reschedEmails[0].text_body.includes('Room 204'))
})

test('event registration enforces duplicates, capacity, reminders, rescheduling, and cancellation', async () => {
  const ev = createEvent(admin, {
    title: 'Capacity Workshop',
    goal: 'Hands-on testing workshop',
    day: futureDay(10),
    startTime: '10:00',
    location: 'Lab 1',
    capacity: 2
  }).event

  // Assign a team member so team reminders are generated too
  createTask(ev.id, admin, {
    title: 'Prepare lab PCs',
    due: futureDay(8),
    essential: true,
    ownerId: 'aditi'
  })

  // Register participant 1
  const reg1 = registerForEvent(ev.id, { name: 'Aarav', email: 'aarav@college.edu' }, student)
  assert.equal(reg1.registration.status, 'registered')

  // Duplicate registration rejected
  assert.throws(() => registerForEvent(ev.id, { name: 'Aarav', email: 'aarav@college.edu' }), /already registered/i)

  // Register participant 2 fills capacity
  registerForEvent(ev.id, { name: 'Diya', email: 'diya@college.edu' })

  // Participant 3 rejected due to capacity
  assert.throws(() => registerForEvent(ev.id, { name: 'Kabir', email: 'kabir@college.edu' }), /full capacity/i)

  // Non-admin cannot view registrations
  assert.throws(() => listEventRegistrations(ev.id, student), /Secretary or Event lead/i)
  assert.equal(listEventRegistrations(ev.id, admin).registrations.length, 2)

  // Verify 3d, 1d, 2h reminders queued for participants & team without duplicates
  syncEventReminders(ev.id)
  syncEventReminders(ev.id) // idempotent second call
  const pRems = db.prepare(
    "SELECT category FROM transactional_emails WHERE reference_type = 'event' AND reference_id = ? AND recipient_email = 'aarav@college.edu' AND category LIKE 'event_reminder_%' AND status = 'pending'"
  ).all(ev.id)
  assert.equal(pRems.length, 3)

  const tRems = db.prepare(
    "SELECT category FROM transactional_emails WHERE reference_type = 'event' AND reference_id = ? AND recipient_email = 'aditi@club.test' AND category LIKE 'team_reminder_%' AND status = 'pending'"
  ).all(ev.id)
  assert.equal(tRems.length, 3)

  // Cancelling a participant registration cancels their pending reminders
  cancelEventRegistration(ev.id, reg1.registration.id, student)
  const afterCancelRems = db.prepare(
    "SELECT count(*) AS c FROM transactional_emails WHERE reference_id = ? AND recipient_email = 'aarav@college.edu' AND category LIKE 'event_reminder_%' AND status = 'pending'"
  ).get(ev.id).c
  assert.equal(afterCancelRems, 0)

  // Rescheduling event cancels old reminders and creates new ones
  editEvent(ev.id, admin, {
    title: ev.title,
    goal: ev.goal,
    day: futureDay(15),
    startTime: '11:30',
    location: 'Auditorium',
    capacity: 2
  })
  const diyaNewRems = db.prepare(
    "SELECT count(*) AS c FROM transactional_emails WHERE reference_id = ? AND recipient_email = 'diya@college.edu' AND category LIKE 'event_reminder_%' AND status = 'pending'"
  ).get(ev.id).c
  assert.equal(diyaNewRems, 3)

  // Cancelling event stops ALL pending reminders and sends cancellation emails
  cancelEvent(ev.id, admin)
  const remainingPending = db.prepare(
    "SELECT count(*) AS c FROM transactional_emails WHERE reference_id = ? AND (category LIKE 'event_reminder_%' OR category LIKE 'team_reminder_%') AND status = 'pending'"
  ).get(ev.id).c
  assert.equal(remainingPending, 0)

  const processed = await processTransactionalQueue(50)
  assert.ok(processed > 0)
})

test('preferences, unsubscribe, webhook updates, permissions, and Email Center selection', async () => {
  const prefs = getOrCreatePreferences('optout@college.edu')
  unsubscribeByToken(prefs.unsubscribe_token, 'reminders')
  const updated = db.prepare('SELECT event_reminders FROM email_preferences WHERE email = ?').get('optout@college.edu')
  assert.equal(updated.event_reminders, 0)

  const skippedId = enqueueTransactionalEmail({
    idempotencyKey: 'test-unsub-rem-1',
    category: 'event_reminder_1d',
    recipientEmail: 'optout@college.edu',
    subject: 'Should be skipped',
    textBody: 'Body',
    htmlBody: '<p>Body</p>'
  })
  assert.ok(skippedId)
  assert.equal(db.prepare('SELECT status FROM transactional_emails WHERE id = ?').get(skippedId).status, 'skipped')

  // Retry backoff grows exponentially
  assert.ok(computeRetryDelayMs(2) > computeRetryDelayMs(1))

  // Webhook updates delivery status
  db.prepare("UPDATE transactional_emails SET provider_message_id = 're_webhook_1' WHERE id = ?").run(skippedId)
  const wh = applyResendWebhookEvent({ type: 'email.delivered', data: { email_id: 're_webhook_1' } })
  assert.equal(wh.updated, true)
  assert.equal(db.prepare('SELECT delivery_status FROM transactional_emails WHERE id = ?').get(skippedId).delivery_status, 'delivered')

  // Admin-only enforcement on Email Center APIs
  assert.throws(() => listCampaigns(student), /Email Center requires/i)
  assert.throws(() => listTransactionalEmails(student), /Email Center requires/i)
  assert.throws(() => previewAudience(student, { audienceType: 'organizing_team' }), /Email Center requires/i)

  // Event participants audience excludes cancelled registrations
  const ev = createEvent(admin, {
    title: 'Center Test Event',
    goal: 'Audience test',
    day: futureDay(8)
  }).event
  const rA = registerForEvent(ev.id, { name: 'Alpha', email: 'alpha@college.edu' })
  registerForEvent(ev.id, { name: 'Beta', email: 'beta@college.edu' })
  cancelEventRegistration(ev.id, rA.registration.id, admin)

  const preview = previewAudience(admin, { audienceType: 'event_participants', audienceRefId: ev.id })
  assert.equal(preview.count, 1)
  assert.equal(preview.recipients[0].email, 'beta@college.edu')

  // Render preview replaces template variables
  const rendered = renderEmailPreview(admin, {
    audienceType: 'event_participants',
    audienceRefId: ev.id,
    subject: 'Hi {{first_name}}',
    body: 'See you at {{event_title}}'
  })
  assert.equal(rendered.sampleRecipient.name, 'Beta')
  assert.equal(rendered.subject, 'Hi Beta')
  assert.equal(rendered.text, 'See you at Center Test Event')

  // Schedule & cancel campaign with explicit selectedEmails
  const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
  const camp = await createOrSendCampaign(admin, {
    mode: 'schedule',
    audienceType: 'organizing_team',
    selectedEmails: ['riya@club.test'],
    subject: 'Team Sync',
    body: 'Quick sync reminder.',
    scheduledFor: futureIso
  })
  assert.equal(camp.campaign.status, 'scheduled')
  assert.equal(camp.campaign.recipient_count, 1)
  const cancelled = cancelCampaign(camp.campaign.id, admin)
  assert.equal(cancelled.campaign.status, 'cancelled')

  // Opt back in works cleanly
  updatePreferencesForEmail('optout@college.edu', { eventReminders: true })
  assert.equal(db.prepare('SELECT event_reminders FROM email_preferences WHERE email = ?').get('optout@college.edu').event_reminders, 1)
})
