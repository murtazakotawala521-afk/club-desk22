import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { db, transaction } from './store.mjs'
import {
  buildHtmlEmail,
  fetchResendDeliveryStatus,
  getAppBaseUrl,
  getMailerStatus,
  isValidEmail,
  normalizeEmail,
  sanitizeHeader,
  sendSingleEmail
} from './mailer.mjs'

const DEFAULT_TIMEZONE_OFFSET = '+05:30'
const REMINDER_OFFSETS = [
  { key: '3d', label: '3 days before', ms: 3 * 24 * 60 * 60 * 1000 },
  { key: '1d', label: '1 day before', ms: 24 * 60 * 60 * 1000 },
  { key: '2h', label: '2 hours before', ms: 2 * 60 * 60 * 1000 }
]

const STATUS_COPY = {
  applied: {
    badge: 'Application Received',
    heading: 'We received your application',
    intro: 'Thank you for applying! Your submission has been recorded and our organizing team will review it shortly.'
  },
  under_review: {
    badge: 'Under Review',
    heading: 'Your application is under review',
    intro: 'Our evaluation team is currently reviewing your application profile and materials. We will share updates once decisions are ready.'
  },
  assessment_pending: {
    badge: 'Action Required',
    heading: 'Assessment requested for your application',
    intro: 'You have been invited to complete a round assessment. Please sign in to Club Desk -> My Applications to view instructions and submit your response.'
  },
  assessment_submitted: {
    badge: 'Assessment Received',
    heading: 'Your assessment submission was received',
    intro: 'We have recorded your assessment submission. Our evaluators will review your work and notify you of the outcome.'
  },
  qualified: {
    badge: 'Congratulations',
    heading: 'You have qualified for the next step',
    intro: 'Great news! You passed this selection round. Sign in to Club Desk -> My Applications to see your round progress and upcoming steps.'
  },
  interview_scheduled: {
    badge: 'Interview Stage',
    heading: 'Your application moved to the interview stage',
    intro: 'Your status has been updated to Interview Scheduled. Please check My Applications (and your interview invite email) for date, time, and location details.'
  },
  selected: {
    badge: 'Selected',
    heading: 'Congratulations — you have been selected!',
    intro: 'We are excited to let you know that you have been selected. Welcome aboard! Please sign in to Club Desk for next steps and team details.'
  },
  waitlisted: {
    badge: 'Waitlisted',
    heading: 'You have been placed on the waitlist',
    intro: 'Thank you for your strong application. You are currently on our waitlist, and we will reach out promptly if a spot opens up.'
  },
  not_qualified: {
    badge: 'Application Update',
    heading: 'Update on your application',
    intro: 'Thank you for taking the time to apply and participate in our selection process. After careful review, we are unable to move your application forward for this cycle. We encourage you to apply to future Club Desk opportunities!'
  }
}

function getMaxRetries() {
  const n = Number(process.env.EMAIL_MAX_RETRIES || 3)
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 3
}

function getRetryBaseMs() {
  const n = Number(process.env.EMAIL_RETRY_BASE_MS || 60000)
  return Number.isFinite(n) && n >= 100 ? n : 60000
}

export function computeRetryDelayMs(attempts) {
  const base = getRetryBaseMs()
  const exp = Math.max(0, Number(attempts || 1) - 1)
  return Math.min(base * Math.pow(2, exp), 30 * 60 * 1000)
}

function remindersEnabled() {
  const raw = String(process.env.EVENT_REMINDERS_ENABLED ?? 'true').trim().toLowerCase()
  return !['false', '0', 'no', 'off'].includes(raw)
}

function getTimezoneOffset() {
  const raw = String(process.env.EVENT_TIMEZONE_OFFSET || DEFAULT_TIMEZONE_OFFSET).trim()
  if (/^[+-]\d{2}:\d{2}$/.test(raw) || raw === 'Z') return raw
  return DEFAULT_TIMEZONE_OFFSET
}

/**
 * Computes an ISO UTC timestamp for an event's start using event.day (YYYY-MM-DD)
 * and event.start_time (HH:MM, defaulting to 09:00) in EVENT_TIMEZONE_OFFSET.
 */
export function computeEventStartIso(event) {
  if (!event?.day || !/^\d{4}-\d{2}-\d{2}$/.test(event.day)) return null
  const rawTime = String(event.start_time || '').trim()
  const time = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : '09:00'
  const offset = getTimezoneOffset()
  const isoCandidate = `${event.day}T${time}:00${offset}`
  const parsed = new Date(isoCandidate)
  if (Number.isNaN(parsed.valueOf())) return null
  return parsed.toISOString()
}

function formatReadableDate(value) {
  if (!value) return 'TBD'
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return String(value)
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date)
}

function formatDayLabel(day) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return String(day || 'TBD')
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.valueOf())) return day
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date)
}

function formatStatusLabel(status) {
  return String(status || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function firstNameOf(name) {
  const clean = sanitizeHeader(name, 80)
  return clean ? clean.split(/\s+/)[0] : 'there'
}

function hashShort(input) {
  return createHash('sha256').update(String(input ?? '')).digest('hex').slice(0, 12)
}

function getEmailForPerson(personId) {
  if (!personId) return null
  return db.prepare(`
    SELECT p.id, p.name, p.role, a.email
    FROM people p
    JOIN accounts a ON a.person_id = p.id
    WHERE p.id = ?
  `).get(personId)
}

// =========================================================================
// COMMUNICATION PREFERENCES & UNSUBSCRIBE
// =========================================================================

export function getOrCreatePreferences(email, personId = null) {
  const cleanEmail = normalizeEmail(email)
  if (!isValidEmail(cleanEmail)) return null
  let existing = db.prepare('SELECT * FROM email_preferences WHERE email = ?').get(cleanEmail)
  if (existing) {
    if (personId && !existing.person_id) {
      db.prepare('UPDATE email_preferences SET person_id = ? WHERE email = ?').run(personId, cleanEmail)
      existing = db.prepare('SELECT * FROM email_preferences WHERE email = ?').get(cleanEmail)
    }
    return existing
  }
  const token = randomBytes(24).toString('base64url')
  const now = new Date().toISOString()
  db.prepare(`
    INSERT OR IGNORE INTO email_preferences
      (email, person_id, task_emails, recruitment_emails, event_reminders, announcements, unsubscribed_all, unsubscribe_token, updated_at)
    VALUES (?, ?, 1, 1, 1, 1, 0, ?, ?)
  `).run(cleanEmail, personId || null, token, now)
  return db.prepare('SELECT * FROM email_preferences WHERE email = ?').get(cleanEmail)
}

export function buildUnsubscribeUrl(email, personId = null) {
  const prefs = getOrCreatePreferences(email, personId)
  if (!prefs) return ''
  return `${getAppBaseUrl()}/unsubscribe?token=${encodeURIComponent(prefs.unsubscribe_token)}`
}

export function getPreferencesByToken(token) {
  const clean = String(token || '').trim()
  if (!clean) return null
  return db.prepare('SELECT email, task_emails, recruitment_emails, event_reminders, announcements, unsubscribed_all, updated_at FROM email_preferences WHERE unsubscribe_token = ?').get(clean)
}

export function updatePreferencesForEmail(email, updates = {}, personId = null) {
  const prefs = getOrCreatePreferences(email, personId)
  if (!prefs) return null
  const taskEmails = updates.taskEmails === undefined ? prefs.task_emails : Number(Boolean(updates.taskEmails))
  const recruitmentEmails = updates.recruitmentEmails === undefined ? prefs.recruitment_emails : Number(Boolean(updates.recruitmentEmails))
  const eventReminders = updates.eventReminders === undefined ? prefs.event_reminders : Number(Boolean(updates.eventReminders))
  const announcements = updates.announcements === undefined ? prefs.announcements : Number(Boolean(updates.announcements))
  const unsubscribedAll = updates.unsubscribedAll === undefined ? prefs.unsubscribed_all : Number(Boolean(updates.unsubscribedAll))
  const now = new Date().toISOString()
  db.prepare(`
    UPDATE email_preferences
    SET task_emails = ?, recruitment_emails = ?, event_reminders = ?, announcements = ?, unsubscribed_all = ?, updated_at = ?
    WHERE email = ?
  `).run(taskEmails, recruitmentEmails, eventReminders, announcements, unsubscribedAll, now, prefs.email)
  return db.prepare('SELECT email, task_emails, recruitment_emails, event_reminders, announcements, unsubscribed_all, updated_at FROM email_preferences WHERE email = ?').get(prefs.email)
}

export function unsubscribeByToken(token, category = 'all') {
  const prefs = db.prepare('SELECT * FROM email_preferences WHERE unsubscribe_token = ?').get(String(token || '').trim())
  if (!prefs) return null
  const patch = {}
  if (category === 'all') patch.unsubscribedAll = true
  else if (category === 'events' || category === 'reminders') patch.eventReminders = false
  else if (category === 'tasks') patch.taskEmails = false
  else if (category === 'recruitment') patch.recruitmentEmails = false
  else if (category === 'announcements') patch.announcements = false
  else patch.unsubscribedAll = true
  return updatePreferencesForEmail(prefs.email, patch, prefs.person_id)
}

export function isEmailAllowedByPreferences(email, category) {
  const cleanEmail = normalizeEmail(email)
  const prefs = db.prepare('SELECT * FROM email_preferences WHERE email = ?').get(cleanEmail)
  if (!prefs) return true
  // Essential registration confirmations & event cancellations bypass non-essential opt-outs.
  if (['event_registration', 'event_cancelled', 'event_rescheduled'].includes(category)) {
    return true
  }
  if (prefs.unsubscribed_all) return false
  if (category === 'task_assigned' || category === 'task_deadline_changed') return Boolean(prefs.task_emails)
  if (category.startsWith('team_reminder_')) return Boolean(prefs.task_emails) && Boolean(prefs.event_reminders)
  if (category.startsWith('event_reminder_')) return Boolean(prefs.event_reminders)
  if (['interview_scheduled', 'interview_rescheduled', 'application_status'].includes(category)) {
    return Boolean(prefs.recruitment_emails)
  }
  if (category === 'announcement') return Boolean(prefs.announcements)
  return true
}

// =========================================================================
// QUEUE & DISPATCH (IDEMPOTENT + SAFE RETRIES)
// =========================================================================

export function enqueueTransactionalEmail({
  idempotencyKey,
  category,
  recipientPersonId = null,
  recipientName = '',
  recipientEmail,
  subject,
  textBody,
  htmlBody,
  replyTo = '',
  referenceType = '',
  referenceId = '',
  scheduledFor = null
}) {
  const cleanEmail = normalizeEmail(recipientEmail)
  if (!isValidEmail(cleanEmail)) return null
  const cleanKey = sanitizeHeader(idempotencyKey, 240)
  if (!cleanKey) throw new Error('idempotencyKey is required')
  const cleanSubject = sanitizeHeader(subject, 180)
  const cleanName = sanitizeHeader(recipientName, 80)
  const cleanReplyTo = replyTo && isValidEmail(replyTo) ? normalizeEmail(replyTo) : ''

  // Respect user preferences before queuing non-essential emails.
  if (!isEmailAllowedByPreferences(cleanEmail, category)) {
    const id = 'tx-' + randomUUID().slice(0, 10)
    const now = new Date().toISOString()
    const res = db.prepare(`
      INSERT OR IGNORE INTO transactional_emails (
        id, idempotency_key, category, recipient_person_id, recipient_name, recipient_email,
        subject, text_body, html_body, reply_to, reference_type, reference_id,
        status, provider, delivery_status, last_error, scheduled_for, max_attempts, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'skipped', ?, 'unsubscribed', 'Recipient opted out of this email category.', ?, ?, ?, ?)
    `).run(
      id, cleanKey, category, recipientPersonId || null, cleanName, cleanEmail,
      cleanSubject, textBody, htmlBody, cleanReplyTo, referenceType, referenceId,
      getMailerStatus().provider, scheduledFor, getMaxRetries(), now, now
    )
    return res.changes === 1 ? id : null
  }

  const id = 'tx-' + randomUUID().slice(0, 10)
  const now = new Date().toISOString()
  const mailer = getMailerStatus()
  const res = db.prepare(`
    INSERT OR IGNORE INTO transactional_emails (
      id, idempotency_key, category, recipient_person_id, recipient_name, recipient_email,
      subject, text_body, html_body, reply_to, reference_type, reference_id,
      status, provider, attempts, max_attempts, scheduled_for, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 0, ?, ?, ?, ?)
  `).run(
    id, cleanKey, category, recipientPersonId || null, cleanName, cleanEmail,
    cleanSubject, textBody, htmlBody, cleanReplyTo, referenceType, referenceId,
    mailer.provider, getMaxRetries(), scheduledFor, now, now
  )
  return res.changes === 1 ? id : null
}

function shouldStillSendReminder(row) {
  if (!row.category.startsWith('event_reminder_') && !row.category.startsWith('team_reminder_')) {
    return { ok: true }
  }
  const event = db.prepare('SELECT id, status FROM events WHERE id = ?').get(row.reference_id)
  if (!event) return { ok: false, reason: 'Event no longer exists.' }
  if (event.status === 'cancelled') return { ok: false, reason: 'Event was cancelled.' }

  if (row.category.startsWith('event_reminder_')) {
    const reg = db.prepare('SELECT status FROM event_registrations WHERE event_id = ? AND email = ?').get(row.reference_id, row.recipient_email)
    if (!reg || reg.status !== 'registered') {
      return { ok: false, reason: 'Participant registration is cancelled or missing.' }
    }
  }
  if (row.category.startsWith('team_reminder_') && row.recipient_person_id) {
    const stillAssigned = db.prepare(
      'SELECT 1 FROM tasks WHERE event_id = ? AND owner_id = ? AND archived_at IS NULL LIMIT 1'
    ).get(row.reference_id, row.recipient_person_id)
    if (!stillAssigned) {
      return { ok: false, reason: 'Team member no longer has active tasks for this event.' }
    }
  }
  return { ok: true }
}

export async function dispatchTransactionalEmail(id) {
  const nowIso = new Date().toISOString()
  let row = null
  transaction(() => {
    const claim = db.prepare(
      "UPDATE transactional_emails SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'pending'"
    ).run(nowIso, id)
    if (claim.changes === 1) {
      row = db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id)
    }
  })
  if (!row) return null

  // Re-check preferences & cancellation right before sending.
  if (!isEmailAllowedByPreferences(row.recipient_email, row.category)) {
    db.prepare(`
      UPDATE transactional_emails
      SET status = 'skipped', delivery_status = 'unsubscribed', last_error = 'Recipient opted out before send.', updated_at = ?
      WHERE id = ?
    `).run(new Date().toISOString(), id)
    return db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id)
  }

  const reminderCheck = shouldStillSendReminder(row)
  if (!reminderCheck.ok) {
    db.prepare(`
      UPDATE transactional_emails
      SET status = 'cancelled', delivery_status = 'cancelled', last_error = ?, updated_at = ?
      WHERE id = ?
    `).run(reminderCheck.reason, new Date().toISOString(), id)
    return db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id)
  }

  const attemptNum = Number(row.attempts || 0) + 1
  const unsubscribeUrl = buildUnsubscribeUrl(row.recipient_email, row.recipient_person_id)
  const result = await sendSingleEmail({
    to: row.recipient_email,
    toName: row.recipient_name,
    subject: row.subject,
    text: row.text_body,
    html: row.html_body,
    replyTo: row.reply_to,
    idempotencyKey: `clubdesk-tx-${row.idempotency_key}`,
    unsubscribeUrl,
    tags: [{ name: 'category', value: row.category }]
  })

  const doneIso = new Date().toISOString()
  if (result.status === 'sent') {
    db.prepare(`
      UPDATE transactional_emails
      SET status = 'sent', provider = ?, provider_message_id = ?, delivery_status = ?,
          attempts = ?, next_retry_at = NULL, last_error = '', sent_at = ?, updated_at = ?
      WHERE id = ?
    `).run(result.provider, result.messageId || '', result.deliveryStatus || 'sent', attemptNum, doneIso, doneIso, id)
  } else if (result.status === 'skipped') {
    db.prepare(`
      UPDATE transactional_emails
      SET status = 'skipped', provider = ?, delivery_status = ?, attempts = ?,
          next_retry_at = NULL, last_error = ?, updated_at = ?
      WHERE id = ?
    `).run(result.provider, result.deliveryStatus || 'skipped', attemptNum, result.error || '', doneIso, id)
  } else if (result.retryable && attemptNum < Number(row.max_attempts || getMaxRetries())) {
    const retryAt = new Date(Date.now() + computeRetryDelayMs(attemptNum)).toISOString()
    db.prepare(`
      UPDATE transactional_emails
      SET status = 'pending', provider = ?, delivery_status = 'retrying', attempts = ?,
          next_retry_at = ?, last_error = ?, updated_at = ?
      WHERE id = ?
    `).run(result.provider, attemptNum, retryAt, result.error || 'Temporary failure; scheduled retry.', doneIso, id)
  } else {
    db.prepare(`
      UPDATE transactional_emails
      SET status = 'failed', provider = ?, delivery_status = 'failed', attempts = ?,
          next_retry_at = NULL, last_error = ?, updated_at = ?
      WHERE id = ?
    `).run(result.provider, attemptNum, result.error || 'Delivery failed.', doneIso, id)
  }

  return db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id)
}

let queueKickTimer = null
export function scheduleImmediateFlush() {
  if (process.env.EMAIL_DISABLE_AUTO_FLUSH === 'true') return
  if (queueKickTimer) return
  queueKickTimer = setTimeout(() => {
    queueKickTimer = null
    processTransactionalQueue().catch(err => {
      console.error('[ClubDesk Notifications] Flush error:', err?.message || err)
    })
  }, 150)
  if (typeof queueKickTimer.unref === 'function') queueKickTimer.unref()
}

export function recoverInterruptedTransactionalEmails() {
  const stuck = db.prepare("SELECT id FROM transactional_emails WHERE status = 'sending'").all()
  if (!stuck.length) return 0
  const now = new Date().toISOString()
  db.prepare(`
    UPDATE transactional_emails
    SET status = 'pending', next_retry_at = ?, last_error = 'Recovered after server restart.', updated_at = ?
    WHERE status = 'sending'
  `).run(now, now)
  return stuck.length
}

let processingQueue = false
export async function processTransactionalQueue(limit = 25) {
  if (processingQueue) return 0
  processingQueue = true
  let processed = 0
  try {
    const now = new Date().toISOString()
    const due = db.prepare(`
      SELECT id FROM transactional_emails
      WHERE status = 'pending'
        AND (scheduled_for IS NULL OR scheduled_for <= ?)
        AND (next_retry_at IS NULL OR next_retry_at <= ?)
      ORDER BY COALESCE(scheduled_for, created_at) ASC
      LIMIT ?
    `).all(now, now, limit)

    for (const row of due) {
      await dispatchTransactionalEmail(row.id)
      processed++
    }
  } finally {
    processingQueue = false
  }
  return processed
}

export async function refreshTransactionalDeliveryStatus(id) {
  const row = db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id)
  if (!row) return null
  if (!row.provider_message_id || row.provider !== 'resend') {
    return { row, updated: false, message: 'Live delivery lookup is only available for Resend messages.' }
  }
  const res = await fetchResendDeliveryStatus(row.provider_message_id)
  if (!res.ok) return { row, updated: false, message: res.error }
  db.prepare('UPDATE transactional_emails SET delivery_status = ?, updated_at = ? WHERE id = ?')
    .run(res.deliveryStatus, new Date().toISOString(), id)
  return { row: db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id), updated: true }
}

// =========================================================================
// PHASE 2A: TASK ASSIGNMENT & DEADLINE CHANGE EMAILS
// =========================================================================

export function notifyTaskAssigned({ task, event, ownerId, actor, activityRef = '' }) {
  if (!task || !event || !ownerId) return null
  const owner = getEmailForPerson(ownerId)
  if (!owner || !isValidEmail(owner.email)) return null
  const baseUrl = getAppBaseUrl()
  const taskLink = `${baseUrl}/?event=${encodeURIComponent(event.id)}&task=${encodeURIComponent(task.id)}`
  const unsubscribeUrl = buildUnsubscribeUrl(owner.email, owner.id)
  const subject = `Task assigned: ${task.title} (${event.title})`
  const description = task.description ? task.description.trim() : 'No additional description provided.'
  const textBody = [
    `Hi ${firstNameOf(owner.name)},`,
    '',
    `${actor?.name || 'An administrator'} assigned you a task on Club Desk.`,
    '',
    `Task: ${task.title}`,
    `Event: ${event.title} (${formatDayLabel(event.day)})`,
    `Deadline: ${formatDayLabel(task.due)}`,
    `Description: ${description}`,
    '',
    `Open task: ${taskLink}`
  ].join('\n')
  const htmlBody = buildHtmlEmail(subject, `Hi ${firstNameOf(owner.name)},\n\n${actor?.name || 'An administrator'} assigned you a new task on Club Desk. Please review the details below and update your progress before the deadline.`, {
    badge: 'Task Assigned',
    heading: task.title,
    details: [
      { label: 'Event', value: `${event.title} (${formatDayLabel(event.day)})` },
      { label: 'Deadline', value: formatDayLabel(task.due) },
      { label: 'Description', value: description },
      { label: 'Priority', value: task.essential ? 'Essential for event day' : 'Standard task' }
    ],
    ctaUrl: taskLink,
    ctaLabel: 'Open Task on Club Desk',
    unsubscribeUrl
  })
  const idem = activityRef
    ? `task-assign:${task.id}:${owner.id}:${activityRef}`
    : `task-assign:${task.id}:${owner.id}:${task.due}`
  const id = enqueueTransactionalEmail({
    idempotencyKey: idem,
    category: 'task_assigned',
    recipientPersonId: owner.id,
    recipientName: owner.name,
    recipientEmail: owner.email,
    subject,
    textBody,
    htmlBody,
    referenceType: 'task',
    referenceId: task.id
  })
  if (id) scheduleImmediateFlush()
  return id
}

export function notifyTaskDeadlineChanged({ task, event, oldDue, newDue, actor }) {
  if (!task || !event || !task.owner_id || !oldDue || !newDue || oldDue === newDue) return null
  const owner = getEmailForPerson(task.owner_id)
  if (!owner || !isValidEmail(owner.email)) return null
  const baseUrl = getAppBaseUrl()
  const taskLink = `${baseUrl}/?event=${encodeURIComponent(event.id)}&task=${encodeURIComponent(task.id)}`
  const unsubscribeUrl = buildUnsubscribeUrl(owner.email, owner.id)
  const subject = `Deadline updated: ${task.title} (${event.title})`
  const description = task.description ? task.description.trim() : 'No additional description provided.'
  const textBody = [
    `Hi ${firstNameOf(owner.name)},`,
    '',
    `The deadline for your task "${task.title}" has been updated by ${actor?.name || 'an administrator'}.`,
    '',
    `Event: ${event.title}`,
    `Previous deadline: ${formatDayLabel(oldDue)}`,
    `New deadline: ${formatDayLabel(newDue)}`,
    `Description: ${description}`,
    '',
    `Open task: ${taskLink}`
  ].join('\n')
  const htmlBody = buildHtmlEmail(subject, `Hi ${firstNameOf(owner.name)},\n\nThe deadline for your assigned task has changed. Please review the updated schedule below.`, {
    badge: 'Deadline Updated',
    heading: task.title,
    details: [
      { label: 'Event', value: `${event.title} (${formatDayLabel(event.day)})` },
      { label: 'Previous deadline', value: formatDayLabel(oldDue) },
      { label: 'New deadline', value: formatDayLabel(newDue) },
      { label: 'Description', value: description }
    ],
    ctaUrl: taskLink,
    ctaLabel: 'View Task Details',
    unsubscribeUrl
  })
  const id = enqueueTransactionalEmail({
    idempotencyKey: `task-due:${task.id}:${owner.id}:${oldDue}->${newDue}`,
    category: 'task_deadline_changed',
    recipientPersonId: owner.id,
    recipientName: owner.name,
    recipientEmail: owner.email,
    subject,
    textBody,
    htmlBody,
    referenceType: 'task',
    referenceId: task.id
  })
  if (id) scheduleImmediateFlush()
  return id
}

// =========================================================================
// PHASE 2B: INTERVIEW SCHEDULING & RESCHEDULING EMAILS
// =========================================================================

export function notifyInterviewScheduled({ interview, application, opportunity, isReschedule = false, previousScheduledFor = '' }) {
  if (!interview || !application || !opportunity) return null
  const email = normalizeEmail(application.snapshot_email)
  if (!isValidEmail(email)) return null
  const baseUrl = getAppBaseUrl()
  const appsUrl = `${baseUrl}/?view=applications`
  const unsubscribeUrl = buildUnsubscribeUrl(email, application.applicant_id)
  const loc = String(interview.location_or_link || '').trim()
  const isUrl = /^https?:\/\//i.test(loc)
  const instructions = String(interview.notes || '').trim() || 'Please join or arrive 5–10 minutes early.'

  const subject = isReschedule
    ? `Interview rescheduled: ${opportunity.title}`
    : `Interview scheduled: ${opportunity.title}`
  const intro = isReschedule
    ? `Hi ${firstNameOf(application.snapshot_name)},\n\nYour interview for ${opportunity.title} (${opportunity.organization}) has been rescheduled. Please note the updated time and details below.`
    : `Hi ${firstNameOf(application.snapshot_name)},\n\nYour interview for ${opportunity.title} (${opportunity.organization}) has been scheduled. We look forward to speaking with you!`

  const details = [
    { label: 'Opportunity', value: `${opportunity.title} · ${opportunity.organization}` },
    ...(isReschedule && previousScheduledFor ? [{ label: 'Previous time', value: previousScheduledFor }] : []),
    { label: isReschedule ? 'New date & time' : 'Date & time', value: interview.scheduled_for },
    { label: 'Location / Link', value: loc, url: isUrl ? loc : '' },
    { label: 'Instructions', value: instructions }
  ]

  const textBody = [
    intro,
    '',
    ...details.map(d => `${d.label}: ${d.value}`),
    '',
    `View My Applications: ${appsUrl}`
  ].join('\n')

  const htmlBody = buildHtmlEmail(subject, intro, {
    badge: isReschedule ? 'Interview Rescheduled' : 'Interview Scheduled',
    heading: isReschedule ? 'Updated interview schedule' : 'You are invited to an interview',
    details,
    ctaUrl: appsUrl,
    ctaLabel: 'View Interview Details',
    unsubscribeUrl
  })

  const idem = isReschedule
    ? `interview-resched:${interview.id}:${hashShort(`${previousScheduledFor}->${interview.scheduled_for}|${loc}|${instructions}`)}`
    : `interview-sched:${interview.id}`

  const id = enqueueTransactionalEmail({
    idempotencyKey: idem,
    category: isReschedule ? 'interview_rescheduled' : 'interview_scheduled',
    recipientPersonId: application.applicant_id,
    recipientName: application.snapshot_name,
    recipientEmail: email,
    subject,
    textBody,
    htmlBody,
    referenceType: 'interview',
    referenceId: interview.id
  })
  if (id) scheduleImmediateFlush()
  return id
}

// =========================================================================
// PHASE 2C: SELECTION RESULT / APPLICATION STATUS EMAILS
// =========================================================================

export function notifyApplicationStatusChanged({ application, opportunity, status, roundTitle = '', publicFeedback = '', versionKey = '' }) {
  if (!application || !opportunity || !status) return null
  const email = normalizeEmail(application.snapshot_email)
  if (!isValidEmail(email)) return null
  const copy = STATUS_COPY[status] || {
    badge: 'Application Update',
    heading: `Application status: ${formatStatusLabel(status)}`,
    intro: 'Your recruitment application status has been updated on Club Desk.'
  }
  const baseUrl = getAppBaseUrl()
  const appsUrl = `${baseUrl}/?view=applications`
  const unsubscribeUrl = buildUnsubscribeUrl(email, application.applicant_id)
  const cleanFeedback = String(publicFeedback || '').trim()
  const statusLabel = formatStatusLabel(status)
  const subject = `${copy.badge}: ${opportunity.title} — ${statusLabel}`

  const details = [
    { label: 'Opportunity', value: `${opportunity.title} (${opportunity.organization})` },
    { label: 'Status', value: statusLabel },
    ...(roundTitle ? [{ label: 'Round', value: roundTitle }] : []),
    ...(cleanFeedback ? [{ label: 'Feedback', value: cleanFeedback }] : [])
  ]
  const intro = `Hi ${firstNameOf(application.snapshot_name)},\n\n${copy.intro}`
  const textBody = [
    intro,
    '',
    ...details.map(d => `${d.label}: ${d.value}`),
    '',
    `View full details: ${appsUrl}`
  ].join('\n')

  const htmlBody = buildHtmlEmail(subject, intro, {
    badge: copy.badge,
    heading: copy.heading,
    details,
    ctaUrl: appsUrl,
    ctaLabel: 'Open My Applications',
    unsubscribeUrl
  })

  const idem = `app-status:${application.id}:${roundTitle || 'overall'}:${status}:${hashShort(cleanFeedback + '|' + versionKey)}`
  const id = enqueueTransactionalEmail({
    idempotencyKey: idem,
    category: 'application_status',
    recipientPersonId: application.applicant_id,
    recipientName: application.snapshot_name,
    recipientEmail: email,
    subject,
    textBody,
    htmlBody,
    referenceType: 'application',
    referenceId: application.id
  })
  if (id) scheduleImmediateFlush()
  return id
}

// =========================================================================
// PHASE 2D & 2E: EVENT REGISTRATION, CANCELLATION, RESCHEDULE & REMINDERS
// =========================================================================

export function notifyEventRegistrationConfirmed({ registration, event }) {
  if (!registration || !event) return null
  const email = normalizeEmail(registration.email)
  if (!isValidEmail(email)) return null
  const baseUrl = getAppBaseUrl()
  const eventUrl = `${baseUrl}/?event=${encodeURIComponent(event.id)}`
  const unsubscribeUrl = buildUnsubscribeUrl(email, registration.person_id)
  const subject = `You're registered: ${event.title}`
  const timeText = event.start_time ? `${formatDayLabel(event.day)} at ${event.start_time}` : formatDayLabel(event.day)
  const intro = `Hi ${firstNameOf(registration.name)},\n\nYour registration for ${event.title} is confirmed! We will send you reminders ahead of the event.`
  const details = [
    { label: 'Event', value: event.title },
    { label: 'Date & time', value: timeText },
    ...(event.location ? [{ label: 'Location', value: event.location }] : []),
    { label: 'About', value: event.goal },
    { label: 'Status', value: formatStatusLabel(registration.status) }
  ]
  const textBody = [
    intro,
    '',
    ...details.map(d => `${d.label}: ${d.value}`),
    '',
    `Event details: ${eventUrl}`,
    `Email preferences: ${unsubscribeUrl}`
  ].join('\n')
  const htmlBody = buildHtmlEmail(subject, intro, {
    badge: 'Registration Confirmed',
    heading: event.title,
    details,
    ctaUrl: eventUrl,
    ctaLabel: 'View Event Details',
    unsubscribeUrl
  })
  const id = enqueueTransactionalEmail({
    idempotencyKey: `event-reg:${event.id}:${email}:${registration.registered_at}`,
    category: 'event_registration',
    recipientPersonId: registration.person_id,
    recipientName: registration.name,
    recipientEmail: email,
    subject,
    textBody,
    htmlBody,
    referenceType: 'registration',
    referenceId: registration.id
  })
  if (id) scheduleImmediateFlush()
  return id
}

export function cancelPendingEventReminders(eventId, email = null) {
  const now = new Date().toISOString()
  if (email) {
    return db.prepare(`
      UPDATE transactional_emails
      SET status = 'cancelled', delivery_status = 'cancelled', last_error = 'Cancelled due to registration/event change.', updated_at = ?
      WHERE reference_type = 'event' AND reference_id = ? AND recipient_email = ? AND status = 'pending'
        AND category LIKE 'event_reminder_%'
    `).run(now, eventId, normalizeEmail(email)).changes
  }
  return db.prepare(`
    UPDATE transactional_emails
    SET status = 'cancelled', delivery_status = 'cancelled', last_error = 'Cancelled due to event reschedule or cancellation.', updated_at = ?
    WHERE reference_type = 'event' AND reference_id = ? AND status = 'pending'
      AND (category LIKE 'event_reminder_%' OR category LIKE 'team_reminder_%')
  `).run(now, eventId).changes
}

function getEventAudienceMembers(eventId) {
  const participants = db.prepare(`
    SELECT id, person_id, name, email
    FROM event_registrations
    WHERE event_id = ? AND status = 'registered'
  `).all(eventId)

  const teamMembers = db.prepare(`
    SELECT DISTINCT p.id AS person_id, p.name, a.email
    FROM tasks t
    JOIN people p ON p.id = t.owner_id
    JOIN accounts a ON a.person_id = p.id
    WHERE t.event_id = ? AND t.archived_at IS NULL
  `).all(eventId)

  return { participants, teamMembers }
}

export function notifyEventCancelled(event) {
  if (!event) return 0
  cancelPendingEventReminders(event.id)
  const { participants, teamMembers } = getEventAudienceMembers(event.id)
  const seen = new Set()
  const cancelledStamp = event.cancelled_at || new Date().toISOString()
  let count = 0
  for (const recipient of [...participants, ...teamMembers]) {
    const email = normalizeEmail(recipient.email)
    if (!isValidEmail(email) || seen.has(email)) continue
    seen.add(email)
    const subject = `Event cancelled: ${event.title}`
    const intro = `Hi ${firstNameOf(recipient.name)},\n\nWe are sorry to let you know that ${event.title} scheduled for ${formatDayLabel(event.day)} has been cancelled. All upcoming reminders for this event have been stopped.`
    const details = [
      { label: 'Event', value: event.title },
      { label: 'Original date', value: formatDayLabel(event.day) },
      ...(event.location ? [{ label: 'Location', value: event.location }] : []),
      { label: 'Status', value: 'Cancelled' }
    ]
    const textBody = [intro, '', ...details.map(d => `${d.label}: ${d.value}`)].join('\n')
    const htmlBody = buildHtmlEmail(subject, intro, {
      badge: 'Event Cancelled',
      heading: event.title,
      details,
      unsubscribeUrl: buildUnsubscribeUrl(email, recipient.person_id)
    })
    const id = enqueueTransactionalEmail({
      idempotencyKey: `event-cancel:${event.id}:${email}:${cancelledStamp}`,
      category: 'event_cancelled',
      recipientPersonId: recipient.person_id || null,
      recipientName: recipient.name,
      recipientEmail: email,
      subject,
      textBody,
      htmlBody,
      referenceType: 'event',
      referenceId: event.id
    })
    if (id) count++
  }
  if (count > 0) scheduleImmediateFlush()
  return count
}

export function notifyEventRescheduled(event, { oldDay, oldStartTime = '', oldLocation = '' }) {
  if (!event) return 0
  cancelPendingEventReminders(event.id)
  const { participants, teamMembers } = getEventAudienceMembers(event.id)
  const seen = new Set()
  const newStamp = computeEventStartIso(event) || `${event.day}T${event.start_time || '09:00'}`
  const oldLabel = oldStartTime ? `${formatDayLabel(oldDay)} at ${oldStartTime}` : formatDayLabel(oldDay)
  const newLabel = event.start_time ? `${formatDayLabel(event.day)} at ${event.start_time}` : formatDayLabel(event.day)
  const eventUrl = `${getAppBaseUrl()}/?event=${encodeURIComponent(event.id)}`
  let count = 0
  for (const recipient of [...participants, ...teamMembers]) {
    const email = normalizeEmail(recipient.email)
    if (!isValidEmail(email) || seen.has(email)) continue
    seen.add(email)
    const subject = `Schedule updated: ${event.title}`
    const intro = `Hi ${firstNameOf(recipient.name)},\n\nDetails for ${event.title} have changed. Your automatic reminders have been updated for the new schedule.`
    const details = [
      { label: 'Event', value: event.title },
      { label: 'Previous schedule', value: oldLabel },
      { label: 'New schedule', value: newLabel },
      ...(event.location ? [{ label: 'Location', value: event.location }] : []),
      ...(oldLocation && oldLocation !== event.location ? [{ label: 'Previous location', value: oldLocation }] : [])
    ]
    const textBody = [intro, '', ...details.map(d => `${d.label}: ${d.value}`), '', `Event page: ${eventUrl}`].join('\n')
    const htmlBody = buildHtmlEmail(subject, intro, {
      badge: 'Event Rescheduled',
      heading: event.title,
      details,
      ctaUrl: eventUrl,
      ctaLabel: 'View Updated Event',
      unsubscribeUrl: buildUnsubscribeUrl(email, recipient.person_id)
    })
    const id = enqueueTransactionalEmail({
      idempotencyKey: `event-resched:${event.id}:${oldDay}|${oldStartTime}|${oldLocation}->${newStamp}|${event.location}:${email}`,
      category: 'event_rescheduled',
      recipientPersonId: recipient.person_id || null,
      recipientName: recipient.name,
      recipientEmail: email,
      subject,
      textBody,
      htmlBody,
      referenceType: 'event',
      referenceId: event.id
    })
    if (id) count++
  }
  syncEventReminders(event.id)
  if (count > 0) scheduleImmediateFlush()
  return count
}

/**
 * Reconciles persistent reminder jobs (3d, 1d, 2h) for one event.
 * - Creates missing future reminders idempotently for registered participants and event task owners.
 * - Cancels pending reminders if event is cancelled or if an older start timestamp no longer matches.
 */
export function syncEventReminders(eventId, nowMs = Date.now()) {
  if (!remindersEnabled()) return 0
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId)
  if (!event) return 0
  if (event.status === 'cancelled' || event.status === 'completed') {
    cancelPendingEventReminders(eventId)
    return 0
  }
  const eventStartIso = computeEventStartIso(event)
  if (!eventStartIso) return 0
  const eventStartMs = new Date(eventStartIso).valueOf()
  if (eventStartMs <= nowMs) return 0

  // Cancel any pending reminders targeting a superseded event schedule.
  const nowIso = new Date(nowMs).toISOString()
  db.prepare(`
    UPDATE transactional_emails
    SET status = 'cancelled', delivery_status = 'cancelled', last_error = 'Superseded by updated event schedule.', updated_at = ?
    WHERE reference_type = 'event' AND reference_id = ? AND status = 'pending'
      AND (category LIKE 'event_reminder_%' OR category LIKE 'team_reminder_%')
      AND idempotency_key NOT LIKE ?
  `).run(nowIso, eventId, `%:${eventStartIso}:%`)

  const { participants, teamMembers } = getEventAudienceMembers(eventId)
  const eventUrl = `${getAppBaseUrl()}/?event=${encodeURIComponent(event.id)}`
  const readableStart = formatReadableDate(eventStartIso)
  let queued = 0

  for (const offset of REMINDER_OFFSETS) {
    const targetMs = eventStartMs - offset.ms
    // Don't retroactively blast reminders that are more than 30 minutes overdue.
    if (targetMs < nowMs - 30 * 60 * 1000) continue
    const scheduledFor = new Date(Math.max(targetMs, nowMs)).toISOString()

    // Participant reminders (registered ONLY)
    for (const p of participants) {
      const email = normalizeEmail(p.email)
      if (!isValidEmail(email)) continue
      const category = `event_reminder_${offset.key}`
      const subject = `Reminder (${offset.label}): ${event.title}`
      const intro = `Hi ${firstNameOf(p.name)},\n\nThis is a friendly reminder that ${event.title} starts in ${offset.label.replace(' before', '')}. We look forward to seeing you there!`
      const details = [
        { label: 'Event', value: event.title },
        { label: 'When', value: readableStart },
        ...(event.location ? [{ label: 'Location', value: event.location }] : []),
        { label: 'About', value: event.goal }
      ]
      const textBody = [intro, '', ...details.map(d => `${d.label}: ${d.value}`), '', `Event page: ${eventUrl}`].join('\n')
      const htmlBody = buildHtmlEmail(subject, intro, {
        badge: `Reminder · ${offset.label}`,
        heading: event.title,
        details,
        ctaUrl: eventUrl,
        ctaLabel: 'View Event Details',
        unsubscribeUrl: buildUnsubscribeUrl(email, p.person_id)
      })
      const id = enqueueTransactionalEmail({
        idempotencyKey: `event-rem:${event.id}:participant:${offset.key}:${eventStartIso}:${email}`,
        category,
        recipientPersonId: p.person_id || null,
        recipientName: p.name,
        recipientEmail: email,
        subject,
        textBody,
        htmlBody,
        referenceType: 'event',
        referenceId: event.id,
        scheduledFor
      })
      if (id) queued++
    }

    // Organizing-team reminders (active task owners for this event)
    for (const m of teamMembers) {
      const email = normalizeEmail(m.email)
      if (!isValidEmail(email)) continue
      const category = `team_reminder_${offset.key}`
      const openTasks = db.prepare(
        "SELECT title, status, due FROM tasks WHERE event_id = ? AND owner_id = ? AND archived_at IS NULL AND status != 'approved' ORDER BY due ASC"
      ).all(event.id, m.person_id)
      const taskSummary = openTasks.length
        ? openTasks.map(t => `• ${t.title} (${formatStatusLabel(t.status)}, due ${formatDayLabel(t.due)})`).join('\n')
        : 'All of your assigned tasks are approved — thank you!'
      const subject = `Team reminder (${offset.label}): ${event.title}`
      const intro = `Hi ${firstNameOf(m.name)},\n\n${event.title} is ${offset.label.replace(' before', '')} away. Here is a quick snapshot of your organizing tasks:\n\n${taskSummary}`
      const details = [
        { label: 'Event', value: event.title },
        { label: 'Starts', value: readableStart },
        ...(event.location ? [{ label: 'Location', value: event.location }] : []),
        { label: 'Pending tasks', value: String(openTasks.length) }
      ]
      const textBody = [intro, '', ...details.map(d => `${d.label}: ${d.value}`), '', `Open event board: ${eventUrl}`].join('\n')
      const htmlBody = buildHtmlEmail(subject, intro, {
        badge: `Team Reminder · ${offset.label}`,
        heading: `${event.title} — Organizing Check-In`,
        details,
        ctaUrl: eventUrl,
        ctaLabel: 'Open Event Board',
        unsubscribeUrl: buildUnsubscribeUrl(email, m.person_id)
      })
      const id = enqueueTransactionalEmail({
        idempotencyKey: `event-rem:${event.id}:team:${offset.key}:${eventStartIso}:${email}`,
        category,
        recipientPersonId: m.person_id,
        recipientName: m.name,
        recipientEmail: email,
        subject,
        textBody,
        htmlBody,
        referenceType: 'event',
        referenceId: event.id,
        scheduledFor
      })
      if (id) queued++
    }
  }
  return queued
}

export function syncAllEventReminders(nowMs = Date.now()) {
  if (!remindersEnabled()) return 0
  const events = db.prepare("SELECT id FROM events WHERE status = 'scheduled'").all()
  let total = 0
  for (const ev of events) {
    total += syncEventReminders(ev.id, nowMs)
  }
  return total
}

// =========================================================================
// WEBHOOK DELIVERY STATUS UPDATES
// =========================================================================

export function applyResendWebhookEvent(payload) {
  const eventType = String(payload?.type || '').trim().toLowerCase()
  const emailId = String(payload?.data?.email_id || payload?.data?.id || '').trim()
  if (!eventType || !emailId) return { updated: false, reason: 'Missing type or email_id.' }

  const statusMap = {
    'email.sent': 'sent',
    'email.delivered': 'delivered',
    'email.delivery_delayed': 'delayed',
    'email.bounced': 'bounced',
    'email.complained': 'complained',
    'email.opened': 'opened',
    'email.clicked': 'clicked'
  }
  const deliveryStatus = statusMap[eventType] || ''
  if (!deliveryStatus) return { updated: false, reason: 'Ignored event type: ' + eventType }

  const now = new Date().toISOString()
  const txChanges = db.prepare('UPDATE transactional_emails SET delivery_status = ?, updated_at = ? WHERE provider_message_id = ?')
    .run(deliveryStatus, now, emailId).changes
  const recChanges = db.prepare('UPDATE email_recipients SET delivery_status = ? WHERE provider_message_id = ?')
    .run(deliveryStatus, emailId).changes

  return { updated: txChanges + recChanges > 0, deliveryStatus, affected: txChanges + recChanges }
}
