import { randomUUID } from 'node:crypto'
import { db, transaction } from './store.mjs'
import { manages, PlannerError } from './planner.mjs'
import { buildHtmlEmail, getMailerStatus, isTestDomain, isValidEmail, normalizeEmail, sanitizeHeader, sendSingleEmail } from './mailer.mjs'
import {
  buildUnsubscribeUrl,
  isEmailAllowedByPreferences,
  processTransactionalQueue,
  recoverInterruptedTransactionalEmails,
  refreshTransactionalDeliveryStatus,
  syncAllEventReminders
} from './notifications.mjs'

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/
const MAX_RECIPIENTS = 500
const SEND_CONCURRENCY = 3
const AUDIENCE_TYPES = [
  'organizing_team',
  'event_team',
  'event_participants',
  'opportunity_applicants',
  'recruitment_team',
  'all_students',
  'manual'
]
const ALLOWED_APP_STATUSES = [
  'applied',
  'under_review',
  'qualified',
  'not_qualified',
  'assessment_pending',
  'assessment_submitted',
  'interview_scheduled',
  'selected',
  'waitlisted'
]
const TEMPLATE_VARIABLES = [
  { key: '{{name}}', label: 'Full name' },
  { key: '{{first_name}}', label: 'First name' },
  { key: '{{email}}', label: 'Email address' },
  { key: '{{role}}', label: 'Role' },
  { key: '{{event_title}}', label: 'Event title' },
  { key: '{{event_day}}', label: 'Event date' },
  { key: '{{opportunity_title}}', label: 'Opportunity title' },
  { key: '{{organization}}', label: 'Organization' },
  { key: '{{status}}', label: 'Application status' },
  { key: '{{team_name}}', label: 'Team name' }
]

const templateById = db.prepare('SELECT * FROM email_templates WHERE id = ?')
const campaignById = db.prepare('SELECT * FROM email_campaigns WHERE id = ?')
const eventById = db.prepare('SELECT * FROM events WHERE id = ?')
const oppById = db.prepare('SELECT * FROM opportunities WHERE id = ?')
const teamById = db.prepare('SELECT * FROM recruitment_teams WHERE id = ?')

function requireEmailAdmin(actor) {
  if (!manages(actor)) {
    throw new PlannerError(403, 'Email Center requires a Secretary or Event lead.')
  }
}

function requiredText(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new PlannerError(400, label + ' must be 1–' + max + ' characters.')
  }
  return value.trim()
}

function optionalText(value, label, max) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new PlannerError(400, label + ' must be text.')
  const trimmed = value.trim()
  if (trimmed.length > max) throw new PlannerError(400, label + ' must be at most ' + max + ' characters.')
  return trimmed
}

function optionalEmail(value, label) {
  const clean = sanitizeHeader(value, 254).toLowerCase()
  if (!clean) return ''
  if (!EMAIL_RE.test(clean)) throw new PlannerError(400, 'Enter a valid ' + label.toLowerCase() + '.')
  return clean
}

function cleanSubject(value) {
  const raw = requiredText(value, 'Subject', 180)
  const sanitized = sanitizeHeader(raw, 180)
  if (!sanitized) throw new PlannerError(400, 'Subject must be 1–180 characters.')
  return sanitized
}

function firstNameOf(name) {
  const clean = String(name || '').trim()
  if (!clean) return 'there'
  return clean.split(/\s+/)[0]
}

function formatStatusLabel(status) {
  return String(status || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function renderTemplate(template, vars = {}) {
  const map = {
    name: vars.name || 'there',
    first_name: vars.first_name || firstNameOf(vars.name),
    email: vars.email || '',
    role: vars.role || '',
    event_title: vars.event_title || '',
    event_day: vars.event_day || '',
    opportunity_title: vars.opportunity_title || '',
    organization: vars.organization || '',
    status: vars.status ? formatStatusLabel(vars.status) : '',
    team_name: vars.team_name || ''
  }
  return String(template || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key) => {
    const k = key.toLowerCase()
    return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : match
  })
}

function parseManualRecipients(raw) {
  const text = typeof raw === 'string' ? raw : ''
  const tokens = text
    .split(/[\n,;]+/)
    .map(part => part.trim())
    .filter(Boolean)

  const recipients = []
  const invalid = []
  const seen = new Set()

  for (const token of tokens) {
    let name = ''
    let email = token
    const angleMatch = token.match(/^(.*?)<([^>]+)>$/)
    if (angleMatch) {
      name = sanitizeHeader(angleMatch[1].replace(/^["']|["']$/g, ''), 80)
      email = angleMatch[2].trim()
    }
    const cleanEmail = sanitizeHeader(email, 254).toLowerCase()
    if (!EMAIL_RE.test(cleanEmail)) {
      invalid.push(token.slice(0, 100))
      continue
    }
    if (seen.has(cleanEmail)) continue
    seen.add(cleanEmail)
    recipients.push({
      personId: null,
      name: name || cleanEmail.split('@')[0],
      email: cleanEmail,
      vars: { name: name || cleanEmail.split('@')[0], email: cleanEmail, role: 'Recipient' }
    })
  }
  return { recipients, invalid }
}

function resolveAudience({ audienceType, audienceRefId, audienceFilter, manualRecipients, selectedEmails } = {}) {
  if (!AUDIENCE_TYPES.includes(audienceType)) {
    throw new PlannerError(400, 'Choose a valid recipient audience.')
  }
  const refId = typeof audienceRefId === 'string' && audienceRefId.trim() ? audienceRefId.trim() : null
  const filter = typeof audienceFilter === 'string' ? audienceFilter.trim() : ''
  const seen = new Set()
  let recipients = []
  let invalid = []
  let label = ''

  const pushUnique = item => {
    const email = sanitizeHeader(item.email, 254).toLowerCase()
    if (!EMAIL_RE.test(email) || seen.has(email)) return
    seen.add(email)
    recipients.push({
      personId: item.personId || null,
      name: sanitizeHeader(item.name || '', 80),
      email,
      vars: {
        name: sanitizeHeader(item.name || '', 80),
        email,
        role: item.role || '',
        event_title: item.eventTitle || '',
        event_day: item.eventDay || '',
        opportunity_title: item.opportunityTitle || '',
        organization: item.organization || '',
        status: item.status || '',
        team_name: item.teamName || ''
      }
    })
  }

  if (audienceType === 'organizing_team') {
    label = 'Organizing Team'
    const rows = db.prepare(`
      SELECT p.id, p.name, p.role, a.email
      FROM people p
      JOIN accounts a ON a.person_id = p.id
      WHERE p.role != 'Student'
      ORDER BY p.name ASC
    `).all()
    for (const r of rows) pushUnique({ personId: r.id, name: r.name, email: r.email, role: r.role })
  } else if (audienceType === 'event_team') {
    if (!refId) throw new PlannerError(400, 'Select an event for the Event Task Team audience.')
    const event = eventById.get(refId)
    if (!event) throw new PlannerError(404, 'Event not found.')
    label = 'Event Team · ' + event.title
    const rows = db.prepare(`
      SELECT DISTINCT p.id, p.name, p.role, a.email
      FROM tasks t
      JOIN people p ON p.id = t.owner_id
      JOIN accounts a ON a.person_id = p.id
      WHERE t.event_id = ? AND t.archived_at IS NULL
      ORDER BY p.name ASC
    `).all(refId)
    for (const r of rows) {
      pushUnique({
        personId: r.id,
        name: r.name,
        email: r.email,
        role: r.role,
        eventTitle: event.title,
        eventDay: event.day
      })
    }
  } else if (audienceType === 'event_participants') {
    if (!refId) throw new PlannerError(400, 'Select an event for the Event Participants audience.')
    const event = eventById.get(refId)
    if (!event) throw new PlannerError(404, 'Event not found.')
    label = 'Event Participants · ' + event.title
    const rows = db.prepare(`
      SELECT r.person_id, r.name, r.email, r.status
      FROM event_registrations r
      WHERE r.event_id = ? AND r.status = 'registered'
      ORDER BY r.registered_at DESC
    `).all(refId)
    for (const r of rows) {
      pushUnique({
        personId: r.person_id,
        name: r.name,
        email: r.email,
        role: 'Participant',
        eventTitle: event.title,
        eventDay: event.day
      })
    }
  } else if (audienceType === 'opportunity_applicants') {
    if (!refId) throw new PlannerError(400, 'Select an opportunity for Opportunity Applicants.')
    const opp = oppById.get(refId)
    if (!opp) throw new PlannerError(404, 'Opportunity not found.')
    if (filter && !ALLOWED_APP_STATUSES.includes(filter)) {
      throw new PlannerError(400, 'Invalid applicant status filter.')
    }
    label = 'Applicants · ' + opp.title + (filter ? ' (' + formatStatusLabel(filter) + ')' : ' (All)')
    const rows = filter
      ? db.prepare(`
          SELECT a.applicant_id, a.snapshot_name, a.snapshot_email, a.status
          FROM opportunity_applications a
          WHERE a.opportunity_id = ? AND a.status = ?
          ORDER BY a.created_at DESC
        `).all(refId, filter)
      : db.prepare(`
          SELECT a.applicant_id, a.snapshot_name, a.snapshot_email, a.status
          FROM opportunity_applications a
          WHERE a.opportunity_id = ?
          ORDER BY a.created_at DESC
        `).all(refId)
    for (const r of rows) {
      pushUnique({
        personId: r.applicant_id,
        name: r.snapshot_name,
        email: r.snapshot_email,
        role: 'Applicant',
        opportunityTitle: opp.title,
        organization: opp.organization,
        status: r.status
      })
    }
  } else if (audienceType === 'recruitment_team') {
    if (!refId) throw new PlannerError(400, 'Select a recruitment team.')
    const team = teamById.get(refId)
    if (!team) throw new PlannerError(404, 'Recruitment team not found.')
    label = 'Recruitment Team · ' + team.name
    const rows = db.prepare(`
      SELECT p.id, p.name, m.team_role, a.email
      FROM recruitment_team_members m
      JOIN people p ON p.id = m.person_id
      JOIN accounts a ON a.person_id = p.id
      WHERE m.team_id = ?
      ORDER BY p.name ASC
    `).all(refId)
    for (const r of rows) {
      pushUnique({
        personId: r.id,
        name: r.name,
        email: r.email,
        role: r.team_role,
        teamName: team.name
      })
    }
  } else if (audienceType === 'all_students') {
    label = 'All Registered Students'
    const rows = db.prepare(`
      SELECT p.id, p.name, p.role, a.email
      FROM people p
      JOIN accounts a ON a.person_id = p.id
      WHERE p.role = 'Student'
      ORDER BY p.name ASC
    `).all()
    for (const r of rows) pushUnique({ personId: r.id, name: r.name, email: r.email, role: r.role })
  } else if (audienceType === 'manual') {
    const parsed = parseManualRecipients(manualRecipients)
    recipients = parsed.recipients
    invalid = parsed.invalid
    label = 'Manual List (' + recipients.length + ')'
  }

  // Allow admins to narrow audience to explicitly selected recipients.
  if (Array.isArray(selectedEmails) && selectedEmails.length > 0) {
    const allowed = new Set(selectedEmails.map(e => normalizeEmail(e)).filter(isValidEmail))
    recipients = recipients.filter(r => allowed.has(r.email))
    label += ` (${recipients.length} selected)`
  }

  if (recipients.length > MAX_RECIPIENTS) {
    throw new PlannerError(400, `Maximum ${MAX_RECIPIENTS} recipients per campaign (got ${recipients.length}).`)
  }

  const testDomainCount = recipients.filter(r => isTestDomain(r.email)).length
  return { recipients, invalid, count: recipients.length, testDomainCount, label, refId, filter }
}

function logEmailAudit(actor, action, detail) {
  db.prepare(
    'INSERT INTO opportunity_activity (opportunity_id, actor_id, action, detail, created_at) VALUES (NULL, ?, ?, ?, ?)'
  ).run(actor.id, action, sanitizeHeader(detail, 240), new Date().toISOString())
}

function refreshCampaignStats(campaignId) {
  const stats = db.prepare(`
    SELECT
      count(*) AS total,
      sum(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent_count,
      sum(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count,
      sum(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped_count,
      sum(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count
    FROM email_recipients
    WHERE campaign_id = ?
  `).get(campaignId)

  const total = Number(stats?.total || 0)
  const sent = Number(stats?.sent_count || 0)
  const failed = Number(stats?.failed_count || 0)
  const skipped = Number(stats?.skipped_count || 0)
  const pending = Number(stats?.pending_count || 0)

  let nextStatus = 'sent'
  if (pending > 0) nextStatus = 'sending'
  else if (failed > 0 && sent > 0) nextStatus = 'partial'
  else if (failed > 0 && sent === 0) nextStatus = 'failed'
  else if (sent === 0 && skipped > 0) nextStatus = 'partial'

  const firstErr = failed > 0
    ? (db.prepare("SELECT error FROM email_recipients WHERE campaign_id = ? AND status = 'failed' LIMIT 1").get(campaignId)?.error || '')
    : (skipped > 0 && sent === 0
        ? (db.prepare("SELECT error FROM email_recipients WHERE campaign_id = ? AND status = 'skipped' LIMIT 1").get(campaignId)?.error || '')
        : '')

  const now = new Date().toISOString()
  db.prepare(`
    UPDATE email_campaigns
    SET status = ?, recipient_count = ?, sent_count = ?, failed_count = ?, skipped_count = ?,
        last_error = ?, sent_at = CASE WHEN ? IN ('sent','partial','failed') THEN COALESCE(sent_at, ?) ELSE sent_at END,
        updated_at = ?
    WHERE id = ?
  `).run(nextStatus, total, sent, failed, skipped, firstErr, nextStatus, now, now, campaignId)
}

async function dispatchCampaign(campaignId) {
  const campaign = campaignById.get(campaignId)
  if (!campaign) return null
  const pending = db.prepare(
    "SELECT * FROM email_recipients WHERE campaign_id = ? AND status = 'pending' ORDER BY id ASC"
  ).all(campaignId)

  const mailer = getMailerStatus()
  db.prepare('UPDATE email_campaigns SET provider = ?, updated_at = ? WHERE id = ?')
    .run(mailer.provider, new Date().toISOString(), campaignId)

  const updateRec = db.prepare(`
    UPDATE email_recipients
    SET status = ?, provider_message_id = ?, delivery_status = ?, attempts = attempts + 1, error = ?, sent_at = ?
    WHERE id = ?
  `)

  let index = 0
  const workers = Array.from({ length: Math.min(SEND_CONCURRENCY, Math.max(1, pending.length)) }, async () => {
    while (index < pending.length) {
      const rec = pending[index++]
      // Respect recipient communication preferences before sending campaign emails.
      if (!isEmailAllowedByPreferences(rec.email, 'announcement')) {
        updateRec.run('skipped', '', 'unsubscribed', 'Recipient unsubscribed from announcements.', null, rec.id)
        continue
      }
      const unsubscribeUrl = buildUnsubscribeUrl(rec.email, rec.person_id)
      const subj = rec.rendered_subject || campaign.subject
      const bodyText = rec.rendered_body || campaign.body
      const result = await sendSingleEmail({
        to: rec.email,
        toName: rec.name,
        subject: subj,
        text: bodyText,
        html: buildHtmlEmail(subj, bodyText, { unsubscribeUrl }),
        replyTo: campaign.reply_to,
        campaignId: campaign.id,
        recipientId: rec.id,
        unsubscribeUrl,
        tags: [{ name: 'type', value: 'campaign' }, { name: 'audience', value: campaign.audience_type }]
      })
      const now = new Date().toISOString()
      updateRec.run(
        result.status,
        result.messageId || '',
        result.deliveryStatus || result.status,
        result.error || '',
        result.status === 'sent' ? now : null,
        rec.id
      )
    }
  })

  await Promise.all(workers)
  refreshCampaignStats(campaignId)
  return campaignById.get(campaignId)
}

function hydrateCampaignRecipients(campaignId, recipients, subject, body) {
  db.prepare('DELETE FROM email_recipients WHERE campaign_id = ?').run(campaignId)
  const insert = db.prepare(`
    INSERT INTO email_recipients (campaign_id, person_id, name, email, rendered_subject, rendered_body, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `)
  for (const r of recipients) {
    const renderedSubject = sanitizeHeader(renderTemplate(subject, r.vars), 180)
    const renderedBody = renderTemplate(body, r.vars)
    insert.run(campaignId, r.personId, r.name, r.email, renderedSubject, renderedBody)
  }
}

export function getEmailMeta(actor) {
  requireEmailAdmin(actor)
  const events = db.prepare(`
    SELECT e.id, e.title, e.day, e.status,
           (SELECT count(DISTINCT t.owner_id) FROM tasks t WHERE t.event_id = e.id AND t.archived_at IS NULL AND t.owner_id IS NOT NULL) AS team_count,
           (SELECT count(*) FROM event_registrations r WHERE r.event_id = e.id AND r.status = 'registered') AS participant_count
    FROM events e ORDER BY e.day, e.title
  `).all()
  const opportunities = db.prepare(`
    SELECT o.id, o.title, o.status,
           (SELECT count(*) FROM opportunity_applications a WHERE a.opportunity_id = o.id) AS applicant_count
    FROM opportunities o ORDER BY o.created_at DESC
  `).all()
  const teams = db.prepare(`
    SELECT t.id, t.name, t.finalized,
           (SELECT count(*) FROM recruitment_team_members m WHERE m.team_id = t.id) AS member_count
    FROM recruitment_teams t ORDER BY t.created_at DESC
  `).all()
  const organizingTeamCount = db.prepare("SELECT count(*) AS c FROM people p JOIN accounts a ON a.person_id = p.id WHERE p.role != 'Student'").get().c
  const allStudentsCount = db.prepare("SELECT count(*) AS c FROM people p JOIN accounts a ON a.person_id = p.id WHERE p.role = 'Student'").get().c
  const templates = db.prepare(`
    SELECT t.*, p.name AS creator_name
    FROM email_templates t
    JOIN people p ON p.id = t.created_by
    ORDER BY t.updated_at DESC, t.name ASC
  `).all()

  return {
    mailer: getMailerStatus(),
    events,
    opportunities,
    teams,
    counts: { organizingTeam: organizingTeamCount, allStudents: allStudentsCount },
    templates,
    variables: TEMPLATE_VARIABLES,
    applicantStatuses: ALLOWED_APP_STATUSES,
    maxRecipients: MAX_RECIPIENTS
  }
}

export function previewAudience(actor, body = {}) {
  requireEmailAdmin(actor)
  const resolved = resolveAudience(body)
  return {
    label: resolved.label,
    count: resolved.count,
    invalid: resolved.invalid,
    testDomainCount: resolved.testDomainCount,
    recipients: resolved.recipients.slice(0, 200).map(r => ({
      name: r.name,
      email: r.email,
      role: r.vars.role || '',
      isTestDomain: isTestDomain(r.email)
    })),
    truncated: resolved.recipients.length > 200
  }
}

export function renderEmailPreview(actor, body = {}) {
  requireEmailAdmin(actor)
  const subject = optionalText(body.subject, 'Subject', 180) || '(No subject)'
  const text = optionalText(body.body, 'Message body', 15000) || ''
  let sampleVars = {
    name: 'Aarav Sharma',
    first_name: 'Aarav',
    email: 'aarav@college.edu',
    role: 'Participant',
    event_title: 'Winter Build Day',
    event_day: '2026-12-26',
    opportunity_title: 'AI Hackathon Team',
    organization: 'Campus Circle',
    status: 'selected',
    team_name: 'Core Build Team'
  }
  if (body.audienceType) {
    try {
      const resolved = resolveAudience({
        audienceType: body.audienceType,
        audienceRefId: body.audienceRefId,
        audienceFilter: body.audienceFilter,
        manualRecipients: body.manualRecipients,
        selectedEmails: body.selectedEmails
      })
      if (resolved.recipients[0]) {
        const recVars = resolved.recipients[0].vars
        sampleVars = {
          ...sampleVars,
          ...recVars,
          first_name: recVars.first_name || firstNameOf(recVars.name)
        }
      }
    } catch {
      // Fallback to default sample variables when audience isn't fully configured yet.
    }
  }
  const renderedSubject = sanitizeHeader(renderTemplate(subject, sampleVars), 180)
  const renderedText = renderTemplate(text, sampleVars)
  return {
    sampleRecipient: { name: sampleVars.name, email: sampleVars.email },
    subject: renderedSubject,
    text: renderedText,
    html: buildHtmlEmail(renderedSubject, renderedText, {
      badge: 'Preview',
      unsubscribeUrl: 'https://example.invalid/unsubscribe'
    })
  }
}

export function listTemplates(actor) {
  requireEmailAdmin(actor)
  return db.prepare(`
    SELECT t.*, p.name AS creator_name
    FROM email_templates t
    JOIN people p ON p.id = t.created_by
    ORDER BY t.updated_at DESC, t.name ASC
  `).all()
}

export function createTemplate(actor, body = {}) {
  requireEmailAdmin(actor)
  const name = requiredText(body.name, 'Template name', 100)
  const category = optionalText(body.category, 'Category', 60) || 'General'
  const subject = cleanSubject(body.subject)
  const text = requiredText(body.body, 'Template body', 15000)
  const id = 'tpl-' + randomUUID().slice(0, 8)
  const now = new Date().toISOString()
  transaction(() => {
    db.prepare(
      'INSERT INTO email_templates (id, name, category, subject, body, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, category, subject, text, actor.id, now, now)
    logEmailAudit(actor, 'created_email_template', name)
  })
  return { template: templateById.get(id), templates: listTemplates(actor) }
}

export function editTemplate(id, actor, body = {}) {
  requireEmailAdmin(actor)
  if (!templateById.get(id)) throw new PlannerError(404, 'Template not found.')
  const name = requiredText(body.name, 'Template name', 100)
  const category = optionalText(body.category, 'Category', 60) || 'General'
  const subject = cleanSubject(body.subject)
  const text = requiredText(body.body, 'Template body', 15000)
  const now = new Date().toISOString()
  transaction(() => {
    db.prepare(
      'UPDATE email_templates SET name = ?, category = ?, subject = ?, body = ?, updated_at = ? WHERE id = ?'
    ).run(name, category, subject, text, now, id)
    logEmailAudit(actor, 'edited_email_template', name)
  })
  return { template: templateById.get(id), templates: listTemplates(actor) }
}

export function deleteTemplate(id, actor) {
  requireEmailAdmin(actor)
  const existing = templateById.get(id)
  if (!existing) throw new PlannerError(404, 'Template not found.')
  transaction(() => {
    db.prepare('DELETE FROM email_templates WHERE id = ?').run(id)
    logEmailAudit(actor, 'deleted_email_template', existing.name)
  })
  return { deleted: true, templates: listTemplates(actor) }
}

export function listCampaigns(actor) {
  requireEmailAdmin(actor)
  const campaigns = db.prepare(`
    SELECT c.*, p.name AS creator_name
    FROM email_campaigns c
    JOIN people p ON p.id = c.created_by
    ORDER BY c.created_at DESC
  `).all()
  const stats = {
    total: campaigns.length,
    drafts: campaigns.filter(c => c.status === 'draft').length,
    scheduled: campaigns.filter(c => c.status === 'scheduled').length,
    sentEmails: campaigns.reduce((sum, c) => sum + Number(c.sent_count || 0), 0),
    issues: campaigns.filter(c => c.status === 'failed' || c.status === 'partial').length
  }
  return { campaigns, stats, mailer: getMailerStatus() }
}

export function getCampaign(id, actor) {
  requireEmailAdmin(actor)
  const campaign = db.prepare(`
    SELECT c.*, p.name AS creator_name
    FROM email_campaigns c
    JOIN people p ON p.id = c.created_by
    WHERE c.id = ?
  `).get(id)
  if (!campaign) throw new PlannerError(404, 'Email campaign not found.')
  const recipients = db.prepare(
    'SELECT id, person_id, name, email, status, delivery_status, attempts, provider_message_id, error, sent_at FROM email_recipients WHERE campaign_id = ? ORDER BY id ASC'
  ).all(id)
  return { campaign, recipients }
}

function validateScheduleTime(scheduledFor) {
  if (typeof scheduledFor !== 'string' || !scheduledFor.trim()) {
    throw new PlannerError(400, 'Choose a scheduled date and time.')
  }
  const date = new Date(scheduledFor.trim())
  if (Number.isNaN(date.valueOf())) {
    throw new PlannerError(400, 'Enter a valid scheduled date and time.')
  }
  if (date.valueOf() <= Date.now()) {
    throw new PlannerError(400, 'Scheduled time must be in the future.')
  }
  return date.toISOString()
}

export async function createOrSendCampaign(actor, body = {}) {
  requireEmailAdmin(actor)
  const mode = ['draft', 'send', 'schedule'].includes(body.mode) ? body.mode : 'draft'
  const subject = cleanSubject(body.subject)
  const text = requiredText(body.body, 'Message body', 15000)
  const replyTo = optionalEmail(body.replyTo, 'Reply-to email')
  const manualRecipients = optionalText(body.manualRecipients, 'Manual recipients', 20000)
  const templateId = body.templateId ? String(body.templateId).trim() : null
  if (templateId && !templateById.get(templateId)) {
    throw new PlannerError(400, 'Selected template does not exist.')
  }

  const resolved = resolveAudience({
    audienceType: body.audienceType,
    audienceRefId: body.audienceRefId,
    audienceFilter: body.audienceFilter,
    manualRecipients,
    selectedEmails: body.selectedEmails
  })

  if (mode !== 'draft' && resolved.count === 0) {
    throw new PlannerError(400, 'Add at least one valid recipient before sending or scheduling.')
  }

  const scheduledFor = mode === 'schedule' ? validateScheduleTime(body.scheduledFor) : null
  const mailer = getMailerStatus()
  const initialStatus = mode === 'send' ? 'sending' : (mode === 'schedule' ? 'scheduled' : 'draft')
  const id = 'em-' + randomUUID().slice(0, 10)
  const now = new Date().toISOString()

  transaction(() => {
    db.prepare(`
      INSERT INTO email_campaigns (
        id, created_by, audience_type, audience_ref_id, audience_filter, audience_label,
        reply_to, template_id, subject, body, manual_recipients, provider, status,
        scheduled_for, recipient_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, actor.id, body.audienceType, resolved.refId, resolved.filter, resolved.label,
      replyTo, templateId, subject, text, body.audienceType === 'manual' ? manualRecipients : '',
      mailer.provider, initialStatus, scheduledFor, resolved.count, now, now
    )
    hydrateCampaignRecipients(id, resolved.recipients, subject, text)
    if (mode === 'schedule') logEmailAudit(actor, 'scheduled_email', `${subject} -> ${resolved.label} (${resolved.count})`)
    else if (mode === 'draft') logEmailAudit(actor, 'drafted_email', `${subject}`)
    else logEmailAudit(actor, 'sent_email', `${subject} -> ${resolved.label} (${resolved.count})`)
  })

  if (mode === 'send') {
    await dispatchCampaign(id)
  }
  return getCampaign(id, actor)
}

export function editCampaign(id, actor, body = {}) {
  requireEmailAdmin(actor)
  const existing = campaignById.get(id)
  if (!existing) throw new PlannerError(404, 'Email campaign not found.')
  if (!['draft', 'scheduled'].includes(existing.status)) {
    throw new PlannerError(409, 'Only draft or scheduled campaigns can be edited.')
  }
  const mode = ['draft', 'schedule'].includes(body.mode) ? body.mode : existing.status
  const subject = cleanSubject(body.subject)
  const text = requiredText(body.body, 'Message body', 15000)
  const replyTo = optionalEmail(body.replyTo, 'Reply-to email')
  const manualRecipients = optionalText(body.manualRecipients, 'Manual recipients', 20000)
  const templateId = body.templateId ? String(body.templateId).trim() : null
  if (templateId && !templateById.get(templateId)) {
    throw new PlannerError(400, 'Selected template does not exist.')
  }

  const resolved = resolveAudience({
    audienceType: body.audienceType,
    audienceRefId: body.audienceRefId,
    audienceFilter: body.audienceFilter,
    manualRecipients,
    selectedEmails: body.selectedEmails
  })
  if (mode === 'schedule' && resolved.count === 0) {
    throw new PlannerError(400, 'Add at least one valid recipient before scheduling.')
  }
  const scheduledFor = mode === 'schedule' ? validateScheduleTime(body.scheduledFor) : null
  const now = new Date().toISOString()

  transaction(() => {
    db.prepare(`
      UPDATE email_campaigns
      SET audience_type = ?, audience_ref_id = ?, audience_filter = ?, audience_label = ?,
          reply_to = ?, template_id = ?, subject = ?, body = ?, manual_recipients = ?,
          status = ?, scheduled_for = ?, recipient_count = ?, updated_at = ?
      WHERE id = ?
    `).run(
      body.audienceType, resolved.refId, resolved.filter, resolved.label,
      replyTo, templateId, subject, text, body.audienceType === 'manual' ? manualRecipients : '',
      mode, scheduledFor, resolved.count, now, id
    )
    hydrateCampaignRecipients(id, resolved.recipients, subject, text)
    logEmailAudit(actor, 'edited_email', subject)
  })
  return getCampaign(id, actor)
}

export async function sendCampaignNow(id, actor) {
  requireEmailAdmin(actor)
  const now = new Date().toISOString()
  transaction(() => {
    const existing = campaignById.get(id)
    if (!existing) throw new PlannerError(404, 'Email campaign not found.')
    if (!['draft', 'scheduled'].includes(existing.status)) {
      throw new PlannerError(409, 'Only draft or scheduled campaigns can be sent now.')
    }
    const pendingCount = db.prepare("SELECT count(*) AS c FROM email_recipients WHERE campaign_id = ? AND status = 'pending'").get(id).c
    if (!pendingCount) {
      throw new PlannerError(400, 'This campaign has no pending recipients.')
    }
    const claim = db.prepare(
      "UPDATE email_campaigns SET status = 'sending', scheduled_for = NULL, updated_at = ? WHERE id = ? AND status IN ('draft','scheduled')"
    ).run(now, id)
    if (!claim.changes) throw new PlannerError(409, 'Campaign is already being processed.')
    logEmailAudit(actor, 'sent_email', `${existing.subject} (${pendingCount} recipients)`)
  })
  await dispatchCampaign(id)
  return getCampaign(id, actor)
}

export function cancelCampaign(id, actor) {
  requireEmailAdmin(actor)
  return transaction(() => {
    const existing = campaignById.get(id)
    if (!existing) throw new PlannerError(404, 'Email campaign not found.')
    if (existing.status !== 'scheduled') {
      throw new PlannerError(409, 'Only scheduled campaigns can be cancelled.')
    }
    db.prepare("UPDATE email_campaigns SET status = 'cancelled', updated_at = ? WHERE id = ?")
      .run(new Date().toISOString(), id)
    logEmailAudit(actor, 'cancelled_email', existing.subject)
    return getCampaign(id, actor)
  })
}

export async function retryFailedRecipients(id, actor) {
  requireEmailAdmin(actor)
  const now = new Date().toISOString()
  let retryCount = 0
  transaction(() => {
    const existing = campaignById.get(id)
    if (!existing) throw new PlannerError(404, 'Email campaign not found.')
    if (!['partial', 'failed'].includes(existing.status)) {
      throw new PlannerError(409, 'Only partial or failed campaigns can retry failed recipients.')
    }
    const reset = db.prepare(
      "UPDATE email_recipients SET status = 'pending', error = '' WHERE campaign_id = ? AND status IN ('failed','pending')"
    ).run(id)
    retryCount = Number(reset.changes || 0)
    if (!retryCount) {
      throw new PlannerError(400, 'There are no failed or pending recipients to retry.')
    }
    const claim = db.prepare(
      "UPDATE email_campaigns SET status = 'sending', updated_at = ? WHERE id = ? AND status IN ('partial','failed')"
    ).run(now, id)
    if (!claim.changes) throw new PlannerError(409, 'Campaign is already being processed.')
    logEmailAudit(actor, 'retried_email', `${existing.subject} (${retryCount} recipients)`)
  })
  await dispatchCampaign(id)
  return getCampaign(id, actor)
}

export function deleteCampaign(id, actor) {
  requireEmailAdmin(actor)
  const existing = campaignById.get(id)
  if (!existing) throw new PlannerError(404, 'Email campaign not found.')
  if (!['draft', 'cancelled'].includes(existing.status)) {
    throw new PlannerError(409, 'Only draft or cancelled campaigns can be deleted.')
  }
  transaction(() => {
    db.prepare('DELETE FROM email_campaigns WHERE id = ?').run(id)
    logEmailAudit(actor, 'deleted_email', existing.subject)
  })
  return { deleted: true }
}

let schedulerRunning = false

export function recoverInterruptedCampaigns() {
  const stuck = db.prepare("SELECT id FROM email_campaigns WHERE status = 'sending'").all()
  if (!stuck.length) return 0
  const now = new Date().toISOString()
  transaction(() => {
    for (const row of stuck) {
      db.prepare(`
        UPDATE email_campaigns
        SET status = 'partial',
            last_error = 'Server restarted while sending. Review recipients and retry pending/failed items if needed.',
            updated_at = ?
        WHERE id = ? AND status = 'sending'
      `).run(now, row.id)
    }
  })
  return stuck.length
}

export async function processDueScheduledEmails() {
  if (schedulerRunning) return 0
  schedulerRunning = true
  let dispatched = 0
  try {
    const now = new Date().toISOString()
    const dueIds = db.prepare(
      "SELECT id FROM email_campaigns WHERE status = 'scheduled' AND scheduled_for IS NOT NULL AND scheduled_for <= ? ORDER BY scheduled_for ASC LIMIT 10"
    ).all(now)

    for (const row of dueIds) {
      let claimed = false
      transaction(() => {
        const res = db.prepare(
          "UPDATE email_campaigns SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'scheduled'"
        ).run(new Date().toISOString(), row.id)
        claimed = res.changes === 1
      })
      if (!claimed) continue
      await dispatchCampaign(row.id)
      dispatched++
    }
  } catch (error) {
    console.error('[ClubDesk Scheduler] Error processing scheduled emails:', error)
  } finally {
    schedulerRunning = false
  }
  return dispatched
}

export function listTransactionalEmails(actor, { status = '', category = '', limit = 150 } = {}) {
  requireEmailAdmin(actor)
  const maxRows = Math.min(Math.max(Number(limit) || 150, 1), 500)
  const clauses = []
  const params = []
  if (status && ['pending', 'sending', 'sent', 'failed', 'skipped', 'cancelled'].includes(status)) {
    clauses.push('status = ?')
    params.push(status)
  }
  if (category && /^[a-z0-9_]+$/.test(category)) {
    clauses.push('category = ?')
    params.push(category)
  }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''
  const rows = db.prepare(`
    SELECT id, category, recipient_person_id, recipient_name, recipient_email,
           subject, reference_type, reference_id, status, provider, provider_message_id,
           delivery_status, attempts, max_attempts, scheduled_for, next_retry_at,
           last_error, sent_at, created_at, updated_at
    FROM transactional_emails
    ${where}
    ORDER BY COALESCE(scheduled_for, created_at) DESC
    LIMIT ?
  `).all(...params, maxRows)

  const stats = db.prepare(`
    SELECT
      count(*) AS total,
      sum(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
      sum(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent,
      sum(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
      sum(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) AS skipped,
      sum(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
    FROM transactional_emails
  `).get()

  return {
    emails: rows,
    stats: {
      total: Number(stats?.total || 0),
      pending: Number(stats?.pending || 0),
      sent: Number(stats?.sent || 0),
      failed: Number(stats?.failed || 0),
      skipped: Number(stats?.skipped || 0),
      cancelled: Number(stats?.cancelled || 0)
    },
    mailer: getMailerStatus()
  }
}

export async function retryTransactionalEmail(id, actor) {
  requireEmailAdmin(actor)
  const existing = db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id)
  if (!existing) throw new PlannerError(404, 'Transactional email not found.')
  if (!['failed', 'skipped'].includes(existing.status)) {
    throw new PlannerError(409, 'Only failed or skipped emails can be retried.')
  }
  const now = new Date().toISOString()
  db.prepare(`
    UPDATE transactional_emails
    SET status = 'pending', next_retry_at = NULL, last_error = '', max_attempts = max_attempts + 1, updated_at = ?
    WHERE id = ?
  `).run(now, id)
  await processTransactionalQueue(10)
  return { email: db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id) }
}

export function cancelTransactionalEmail(id, actor) {
  requireEmailAdmin(actor)
  const existing = db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id)
  if (!existing) throw new PlannerError(404, 'Transactional email not found.')
  if (existing.status !== 'pending') {
    throw new PlannerError(409, 'Only pending scheduled emails can be cancelled.')
  }
  const now = new Date().toISOString()
  db.prepare(`
    UPDATE transactional_emails
    SET status = 'cancelled', delivery_status = 'cancelled', last_error = ?, updated_at = ?
    WHERE id = ?
  `).run('Cancelled by ' + actor.name, now, id)
  return { email: db.prepare('SELECT * FROM transactional_emails WHERE id = ?').get(id) }
}

export async function refreshTransactionalEmailStatus(id, actor) {
  requireEmailAdmin(actor)
  const result = await refreshTransactionalDeliveryStatus(id)
  if (!result) throw new PlannerError(404, 'Transactional email not found.')
  return result
}

export function startEmailScheduler() {
  recoverInterruptedCampaigns()
  recoverInterruptedTransactionalEmails()
  const raw = Number(process.env.EMAIL_POLL_INTERVAL_MS || 30000)
  const intervalMs = Number.isFinite(raw) && raw >= 5000 ? raw : 30000
  const tick = () => {
    try { syncAllEventReminders() } catch (err) { console.error('[ClubDesk Scheduler] Reminder sync error:', err?.message || err) }
    processDueScheduledEmails()
    processTransactionalQueue().catch(err => console.error('[ClubDesk Scheduler] Queue error:', err?.message || err))
  }
  const timer = setInterval(tick, intervalMs)
  if (typeof timer.unref === 'function') timer.unref()
  const startup = setTimeout(tick, 1500)
  if (typeof startup.unref === 'function') startup.unref()
  return () => {
    clearInterval(timer)
    clearTimeout(startup)
  }
}
