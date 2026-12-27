import './env.mjs'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import {
  archiveTask, assignTask, buildDashboard, cancelEvent, createEvent, createTask,
  editEvent, editTask, getEvent, listEvents, PlannerError, reviewTask, updateTask,
  reportBlocker, resolveBlocker
} from './planner.mjs'
import { actorFor, registerStudent, signIn, signOut } from './auth.mjs'
import {
  addRound, addTeamMember, applyToOpportunity, createOpportunity, createTeam,
  editOpportunity, editRound, evaluateCandidate, finalizeTeam, getMyApplications,
  getOpportunity, getOpportunityDashboardSummary, getProfile, getSelectionCenter,
  listOpportunities, listPublicOpportunities, listTeams, publishRoundResults,
  rescheduleInterview, saveProfile, scheduleInterview, setOpportunityStatus, submitAssessment
} from './opportunities.mjs'
import {
  cancelCampaign, cancelTransactionalEmail, createOrSendCampaign, createTemplate,
  deleteCampaign, deleteTemplate, editCampaign, editTemplate, getCampaign, getEmailMeta,
  listCampaigns, listTemplates, listTransactionalEmails, previewAudience,
  refreshTransactionalEmailStatus, renderEmailPreview, retryFailedRecipients,
  retryTransactionalEmail, sendCampaignNow, startEmailScheduler
} from './emails.mjs'
import {
  cancelEventRegistration, listEventRegistrations, listMyEventRegistrations,
  listPublicEvents, registerForEvent
} from './registrations.mjs'
import {
  applyResendWebhookEvent, getOrCreatePreferences, getPreferencesByToken,
  unsubscribeByToken, updatePreferencesForEmail
} from './notifications.mjs'
import { escapeHtml, getAppBaseUrl, verifyResendWebhookSignature } from './mailer.mjs'
import { handleHelpChat } from './help-bot.mjs'

const types = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/opportunities.js': ['opportunities.js', 'text/javascript'],
  '/emails.js': ['emails.js', 'text/javascript'],
  '/help-chat.js': ['help-chat.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/images/cover-build-day.jpg': ['images/cover-build-day.jpg', 'image/jpeg'],
  '/images/cover-showcase.jpg': ['images/cover-showcase.jpg', 'image/jpeg'],
  '/images/cover-workshop.jpg': ['images/cover-workshop.jpg', 'image/jpeg'],
  '/images/placeholder-member-1.jpg': ['images/placeholder-member-1.jpg', 'image/jpeg'],
  '/images/placeholder-member-2.jpg': ['images/placeholder-member-2.jpg', 'image/jpeg'],
  '/images/placeholder-member-3.jpg': ['images/placeholder-member-3.jpg', 'image/jpeg']
}
const staticFiles = new Map(Object.entries(types).map(([path, [file, type]]) => [
  path, [readFileSync(new URL('../public/' + file, import.meta.url)), type]
]))

function send(response, status, body, type = 'application/json') {
  const contentType = type.startsWith('text/') || type === 'application/json' ? type + '; charset=utf-8' : type
  response.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': type.startsWith('image/') ? 'public, max-age=3600' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  })
  response.end(type === 'application/json' ? JSON.stringify(body) : body)
}

async function readRawBody(request, maxBytes = 65536) {
  let body = ''
  for await (const chunk of request.setEncoding('utf8')) {
    body += chunk
    if (body.length > maxBytes) {
      request.resume()
      throw new PlannerError(413, 'Request too large.')
    }
  }
  return body
}

async function readJson(request, maxBytes = 8192) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new PlannerError(415, 'Use application/json.')
  }
  const body = await readRawBody(request, maxBytes)
  try {
    const value = JSON.parse(body)
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch {
    throw new PlannerError(400, 'A valid JSON object is required.')
  }
}

function tryActorFor(request) {
  try {
    return actorFor(request)
  } catch {
    return null
  }
}

function isAllowedOrigin(request) {
  const origin = request.headers.origin
  if (!origin) return true
  const host = request.headers.host
  if (origin === 'http://' + host || origin === 'https://' + host) return true
  try {
    const base = new URL(getAppBaseUrl())
    if (origin === base.origin) return true
  } catch {
    // ignore malformed APP_BASE_URL
  }
  return false
}

function renderUnsubscribePage(token, message = '', error = '') {
  const prefs = token ? getPreferencesByToken(token) : null
  const bodyHtml = !token || !prefs
    ? `<p style="color:#9F1239;">This unsubscribe link is invalid or expired.</p>`
    : `<p>Managing email preferences for <strong>${escapeHtml(prefs.email)}</strong></p>
       ${message ? `<p style="padding:10px 12px;border-radius:8px;background:#DCFCE7;color:#166534;font-weight:600;">${escapeHtml(message)}</p>` : ''}
       ${error ? `<p style="padding:10px 12px;border-radius:8px;background:#FFE4E6;color:#9F1239;font-weight:600;">${escapeHtml(error)}</p>` : ''}
       <p style="font-size:14px;color:#475569;">Current status: <strong>${prefs.unsubscribed_all ? 'Unsubscribed from all non-essential emails' : 'Subscribed'}</strong></p>
       <form method="POST" action="/unsubscribe?token=${encodeURIComponent(token)}" style="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;">
         <button type="submit" name="action" value="reminders" style="padding:10px 16px;border-radius:8px;border:1px solid #CBD5E1;background:#FFFFFF;cursor:pointer;font-weight:600;">Mute event reminders</button>
         <button type="submit" name="action" value="announcements" style="padding:10px 16px;border-radius:8px;border:1px solid #CBD5E1;background:#FFFFFF;cursor:pointer;font-weight:600;">Mute announcements</button>
         <button type="submit" name="action" value="all" style="padding:10px 16px;border-radius:8px;border:0;background:#6D5CE8;color:#FFFFFF;cursor:pointer;font-weight:600;">Unsubscribe from all</button>
       </form>`

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email Preferences · Club Desk</title></head>
<body style="margin:0;padding:40px 16px;background:#F8FAFC;font-family:Inter,'Segoe UI',system-ui,sans-serif;color:#1E293B;">
  <main style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;padding:28px;box-shadow:0 8px 24px rgba(15,23,42,.06);">
    <h1 style="margin:0 0 12px;font-size:22px;">&#10035; Club Desk Email Preferences</h1>
    ${bodyHtml}
    <p style="margin-top:24px;"><a href="/" style="color:#6D5CE8;text-decoration:none;font-weight:600;">&larr; Back to Club Desk</a></p>
  </main>
</body>
</html>`
}

createServer(async (request, response) => {
  try {
    const parsedUrl = new URL(request.url, 'http://localhost')
    const { pathname, searchParams } = parsedUrl
    const { method } = request
    const file = staticFiles.get(pathname)
    if (method === 'GET' && file) return send(response, 200, ...file)

    // Resend webhook uses cryptographic signature verification instead of session/Origin checks.
    if (method === 'POST' && pathname === '/api/webhooks/resend') {
      const rawBody = await readRawBody(request, 131072)
      if (!verifyResendWebhookSignature(rawBody, request.headers)) {
        return send(response, 401, { error: 'Invalid webhook signature.' })
      }
      let payload
      try { payload = JSON.parse(rawBody) } catch { return send(response, 400, { error: 'Invalid JSON.' }) }
      return send(response, 200, applyResendWebhookEvent(payload))
    }

    // Token-based unsubscribe HTML page (supports RFC 8058 one-click POST and browser forms).
    if (pathname === '/unsubscribe') {
      const token = searchParams.get('token') || ''
      if (method === 'GET') {
        return send(response, 200, renderUnsubscribePage(token), 'text/html')
      }
      if (method === 'POST') {
        const raw = await readRawBody(request, 4096)
        const form = new URLSearchParams(raw)
        const action = form.get('action') || 'all'
        const updated = unsubscribeByToken(token, action)
        if (!updated) return send(response, 404, renderUnsubscribePage(token, '', 'Invalid unsubscribe token.'), 'text/html')
        return send(response, 200, renderUnsubscribePage(token, 'Your email preferences have been updated.'), 'text/html')
      }
    }

    if (method === 'POST' && !isAllowedOrigin(request)) {
      throw new PlannerError(403, 'Open the app directly to make changes.')
    }

    if (method === 'POST' && pathname === '/api/login') {
      return send(response, 200, signIn(request, response, await readJson(request)))
    }
    if (method === 'POST' && pathname === '/api/register') {
      return send(response, 201, registerStudent(request, response, await readJson(request)))
    }
    if (method === 'GET' && pathname === '/api/public/opportunities') {
      return send(response, 200, listPublicOpportunities())
    }
    if (method === 'GET' && pathname === '/api/public/events') {
      return send(response, 200, listPublicEvents())
    }
    const pubEvReg = pathname.match(/^\/api\/public\/events\/([\w-]+)\/register$/)
    if (pubEvReg && method === 'POST') {
      return send(response, 201, registerForEvent(pubEvReg[1], await readJson(request), tryActorFor(request)))
    }
    if (method === 'GET' && pathname === '/api/unsubscribe') {
      const prefs = getPreferencesByToken(searchParams.get('token') || '')
      if (!prefs) throw new PlannerError(404, 'Unsubscribe token not found.')
      return send(response, 200, prefs)
    }
    if (method === 'POST' && pathname === '/api/unsubscribe') {
      const payload = await readJson(request)
      const updated = unsubscribeByToken(payload.token, payload.category || 'all')
      if (!updated) throw new PlannerError(404, 'Unsubscribe token not found.')
      return send(response, 200, updated)
    }

    if (!pathname.startsWith('/api/')) return send(response, 404, { error: 'Route not found.' })
    const actor = actorFor(request)
    if (pathname === '/api/help-chat') {
      if (method !== 'POST') {
        return send(response, 405, { success: false, error: 'Use POST for /api/help-chat.' })
      }
      const payload = await readJson(request, 8192)
      const result = await handleHelpChat(actor, payload)
      return send(response, result.status, result.body)
    }
    if (method === 'GET' && pathname === '/api/session') return send(response, 200, actor)
    if (method === 'POST' && pathname === '/api/logout') {
      await readJson(request)
      signOut(request, response)
      return send(response, 200, { signedOut: true })
    }
    if (method === 'GET' && pathname === '/api/email-preferences') {
      const prefs = getOrCreatePreferences(actor.email, actor.id)
      return send(response, 200, {
        email: prefs.email,
        task_emails: prefs.task_emails,
        recruitment_emails: prefs.recruitment_emails,
        event_reminders: prefs.event_reminders,
        announcements: prefs.announcements,
        unsubscribed_all: prefs.unsubscribed_all,
        updated_at: prefs.updated_at
      })
    }
    if (method === 'POST' && pathname === '/api/email-preferences') {
      return send(response, 200, updatePreferencesForEmail(actor.email, await readJson(request), actor.id))
    }
    if (method === 'GET' && pathname === '/api/my-registrations') {
      return send(response, 200, listMyEventRegistrations(actor))
    }
    if (method === 'GET' && pathname === '/api/dashboard') {
      return send(response, 200, { ...buildDashboard(), opportunities: getOpportunityDashboardSummary(actor) })
    }
    if (method === 'GET' && pathname === '/api/profile') return send(response, 200, getProfile(actor))
    if (method === 'POST' && pathname === '/api/profile') return send(response, 200, saveProfile(actor, await readJson(request)))
    if (method === 'GET' && pathname === '/api/opportunities') return send(response, 200, listOpportunities(actor))
    if (method === 'POST' && pathname === '/api/opportunities') return send(response, 201, createOpportunity(actor, await readJson(request)))
    const oppPath = pathname.match(/^\/api\/opportunities\/([\w-]+)(\/edit|\/status|\/apply|\/rounds|\/applicants)?$/)
    if (oppPath && method === 'GET' && !oppPath[2]) return send(response, 200, getOpportunity(oppPath[1], actor))
    if (oppPath && method === 'GET' && oppPath[2] === '/applicants') return send(response, 200, getSelectionCenter(oppPath[1], actor))
    if (oppPath && method === 'POST') {
      const payload = await readJson(request)
      if (oppPath[2] === '/edit') return send(response, 200, editOpportunity(oppPath[1], actor, payload))
      if (oppPath[2] === '/status') return send(response, 200, setOpportunityStatus(oppPath[1], actor, payload))
      if (oppPath[2] === '/apply') return send(response, 201, applyToOpportunity(oppPath[1], actor, payload))
      if (oppPath[2] === '/rounds') return send(response, 201, addRound(oppPath[1], actor, payload))
    }
    const roundPath = pathname.match(/^\/api\/rounds\/([\w-]+)(\/edit|\/publish)$/)
    if (roundPath && method === 'POST') {
      const payload = await readJson(request)
      if (roundPath[2] === '/edit') return send(response, 200, editRound(roundPath[1], actor, payload))
      if (roundPath[2] === '/publish') return send(response, 200, publishRoundResults(roundPath[1], actor))
    }
    if (method === 'GET' && pathname === '/api/my-applications') return send(response, 200, getMyApplications(actor))
    const appPath = pathname.match(/^\/api\/applications\/([\w-]+)(\/assessment|\/evaluate|\/interview)$/)
    if (appPath && method === 'POST') {
      const payload = await readJson(request)
      if (appPath[2] === '/assessment') return send(response, 200, submitAssessment(appPath[1], actor, payload))
      if (appPath[2] === '/evaluate') return send(response, 200, evaluateCandidate(appPath[1], actor, payload))
      if (appPath[2] === '/interview') return send(response, 200, scheduleInterview(appPath[1], actor, payload))
    }
    const ivPath = pathname.match(/^\/api\/interviews\/([\w-]+)\/reschedule$/)
    if (ivPath && method === 'POST') {
      return send(response, 200, rescheduleInterview(ivPath[1], actor, await readJson(request)))
    }
    if (method === 'GET' && pathname === '/api/teams') return send(response, 200, listTeams(actor))
    if (method === 'POST' && pathname === '/api/teams') return send(response, 201, createTeam(actor, await readJson(request)))
    const teamPath = pathname.match(/^\/api\/teams\/([\w-]+)(\/members|\/finalize)$/)
    if (teamPath && method === 'POST') {
      const payload = await readJson(request)
      if (teamPath[2] === '/members') return send(response, 200, addTeamMember(teamPath[1], actor, payload))
      if (teamPath[2] === '/finalize') return send(response, 200, finalizeTeam(teamPath[1], actor))
    }
    if (method === 'GET' && pathname === '/api/emails/meta') return send(response, 200, getEmailMeta(actor))
    if (method === 'POST' && pathname === '/api/emails/preview') {
      return send(response, 200, previewAudience(actor, await readJson(request, 65536)))
    }
    if (method === 'POST' && pathname === '/api/emails/render-preview') {
      return send(response, 200, renderEmailPreview(actor, await readJson(request, 65536)))
    }
    if (method === 'GET' && pathname === '/api/emails/transactional') {
      return send(response, 200, listTransactionalEmails(actor, {
        status: searchParams.get('status') || '',
        category: searchParams.get('category') || '',
        limit: searchParams.get('limit') || 150
      }))
    }
    const txPath = pathname.match(/^\/api\/emails\/transactional\/([\w-]+)(\/retry|\/cancel|\/refresh-status)$/)
    if (txPath && method === 'POST') {
      await readJson(request)
      if (txPath[2] === '/retry') return send(response, 200, await retryTransactionalEmail(txPath[1], actor))
      if (txPath[2] === '/cancel') return send(response, 200, cancelTransactionalEmail(txPath[1], actor))
      if (txPath[2] === '/refresh-status') return send(response, 200, await refreshTransactionalEmailStatus(txPath[1], actor))
    }
    if (method === 'GET' && pathname === '/api/emails/templates') return send(response, 200, listTemplates(actor))
    if (method === 'POST' && pathname === '/api/emails/templates') {
      return send(response, 201, createTemplate(actor, await readJson(request, 65536)))
    }
    const emailTplPath = pathname.match(/^\/api\/emails\/templates\/([\w-]+)(\/edit|\/delete)$/)
    if (emailTplPath && method === 'POST') {
      const payload = await readJson(request, 65536)
      if (emailTplPath[2] === '/edit') return send(response, 200, editTemplate(emailTplPath[1], actor, payload))
      if (emailTplPath[2] === '/delete') return send(response, 200, deleteTemplate(emailTplPath[1], actor))
    }
    if (method === 'GET' && pathname === '/api/emails/campaigns') return send(response, 200, listCampaigns(actor))
    if (method === 'POST' && pathname === '/api/emails/campaigns') {
      return send(response, 201, await createOrSendCampaign(actor, await readJson(request, 65536)))
    }
    const emailCampPath = pathname.match(/^\/api\/emails\/campaigns\/([\w-]+)(\/edit|\/send|\/cancel|\/retry|\/delete)?$/)
    if (emailCampPath && method === 'GET' && !emailCampPath[2]) {
      return send(response, 200, getCampaign(emailCampPath[1], actor))
    }
    if (emailCampPath && method === 'POST' && emailCampPath[2]) {
      const payload = await readJson(request, 65536)
      if (emailCampPath[2] === '/edit') return send(response, 200, editCampaign(emailCampPath[1], actor, payload))
      if (emailCampPath[2] === '/send') return send(response, 200, await sendCampaignNow(emailCampPath[1], actor))
      if (emailCampPath[2] === '/cancel') return send(response, 200, cancelCampaign(emailCampPath[1], actor))
      if (emailCampPath[2] === '/retry') return send(response, 200, await retryFailedRecipients(emailCampPath[1], actor))
      if (emailCampPath[2] === '/delete') return send(response, 200, deleteCampaign(emailCampPath[1], actor))
    }
    if (method === 'GET' && pathname === '/api/events') return send(response, 200, listEvents())
    if (method === 'POST' && pathname === '/api/events') {
      return send(response, 201, createEvent(actor, await readJson(request)))
    }
    const eventRegCancel = pathname.match(/^\/api\/events\/([\w-]+)\/registrations\/([\w-]+)\/cancel$/)
    if (eventRegCancel && method === 'POST') {
      await readJson(request)
      return send(response, 200, cancelEventRegistration(eventRegCancel[1], eventRegCancel[2], actor))
    }
    const eventPath = pathname.match(/^\/api\/events\/([\w-]+)(\/tasks|\/edit|\/cancel|\/registrations|\/register)?$/)
    if (eventPath && method === 'GET' && !eventPath[2]) return send(response, 200, getEvent(eventPath[1]))
    if (eventPath && method === 'GET' && eventPath[2] === '/registrations') return send(response, 200, listEventRegistrations(eventPath[1], actor))
    if (eventPath && method === 'POST' && eventPath[2] === '/tasks') {
      return send(response, 201, createTask(eventPath[1], actor, await readJson(request)))
    }
    if (eventPath && method === 'POST' && eventPath[2] === '/edit') {
      return send(response, 200, editEvent(eventPath[1], actor, await readJson(request)))
    }
    if (eventPath && method === 'POST' && eventPath[2] === '/cancel') {
      await readJson(request)
      return send(response, 200, cancelEvent(eventPath[1], actor))
    }
    if (eventPath && method === 'POST' && eventPath[2] === '/register') {
      return send(response, 201, registerForEvent(eventPath[1], await readJson(request), actor))
    }
    const taskPath = pathname.match(/^\/api\/tasks\/([\w-]+)(\/submission|\/assignee|\/edit|\/archive|\/review|\/blocker|\/resolve)?$/)
    if (taskPath && method === 'POST') {
      const payload = await readJson(request)
      if (taskPath[2] === '/archive') return send(response, 200, archiveTask(taskPath[1], actor))
      if (taskPath[2] === '/review') return send(response, 200, reviewTask(taskPath[1], actor, payload))
      if (taskPath[2] === '/blocker') return send(response, 200, reportBlocker(taskPath[1], actor, { description: payload.description ?? payload.note }))
      if (taskPath[2] === '/resolve') return send(response, 200, resolveBlocker(taskPath[1], actor, { resolution: payload.resolution ?? payload.note }))
      if (taskPath[2] === '/edit') return send(response, 200, editTask(taskPath[1], actor, payload))
      if (taskPath[2] === '/assignee') return send(response, 200, assignTask(taskPath[1], actor, payload))
      if (taskPath[2] === '/submission') payload.action = 'submitted'
      return send(response, 200, updateTask(taskPath[1], actor, payload))
    }
    return send(response, 404, { error: 'Route not found.' })
  } catch (error) {
    if (error instanceof PlannerError) return send(response, error.status, { error: error.message })
    console.error(error)
    return send(response, 500, { error: 'Something went wrong.' })
  }
}).listen(Number(process.env.PORT || 3000), '127.0.0.1', function () {
  startEmailScheduler()
  console.log('Club Event Planner at http://127.0.0.1:' + this.address().port)
})
