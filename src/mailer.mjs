import { randomUUID } from 'node:crypto'

const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const REQUEST_TIMEOUT_MS = 15000

export function sanitizeHeader(value, maxLength = 254) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildHtmlEmail(subject, text) {
  const safeSubject = escapeHtml(subject)
  const paragraphs = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map(block => '<p style="margin:0 0 14px;line-height:1.6;color:#1E293B;">' + escapeHtml(block).replace(/\n/g, '<br>') + '</p>')
    .join('')

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${safeSubject}</title></head>
<body style="margin:0;padding:24px;background:#F8FAFC;font-family:Inter,'Segoe UI',system-ui,-apple-system,sans-serif;color:#1E293B;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;overflow:hidden;">
    <div style="background:#111827;color:#FFFFFF;padding:18px 24px;">
      <strong style="font-size:16px;letter-spacing:-0.02em;">&#10035; Club Desk</strong>
    </div>
    <div style="padding:24px;">
      ${paragraphs}
    </div>
    <div style="padding:14px 24px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;">
      Sent via Club Desk Admin Email Communication System.
    </div>
  </div>
</body>
</html>`
}

export function isTestDomain(email) {
  const lower = String(email || '').trim().toLowerCase()
  const domain = lower.split('@')[1] || ''
  return domain === 'test' || domain.endsWith('.test') || domain === 'example.test' || domain.endsWith('.local')
}

export function getMailerStatus() {
  const explicit = String(process.env.EMAIL_PROVIDER || '').trim().toLowerCase()
  const apiKey = String(process.env.RESEND_API_KEY || '').trim()
  const provider = explicit === 'console'
    ? 'console'
    : (explicit === 'resend' || apiKey ? 'resend' : 'console')
  const from = sanitizeHeader(process.env.EMAIL_FROM || 'Club Desk <onboarding@resend.dev>', 180)
  const replyTo = sanitizeHeader(process.env.EMAIL_REPLY_TO || '', 254)
  const allowTestDomain = String(process.env.EMAIL_ALLOW_TEST_DOMAIN || '').toLowerCase() === 'true'
  const configured = provider === 'console' || Boolean(apiKey)

  return {
    provider,
    configured,
    dryRun: provider === 'console',
    from,
    replyTo,
    allowTestDomain,
    modeLabel: provider === 'resend'
      ? (apiKey ? 'Resend Live API' : 'Resend (API key missing)')
      : 'Console Dry-Run'
  }
}

export async function sendSingleEmail({ to, toName, subject, text, replyTo, campaignId, recipientId }) {
  const mailer = getMailerStatus()
  const cleanTo = sanitizeHeader(to, 254).toLowerCase()
  const cleanSubject = sanitizeHeader(subject, 180)
  const cleanReplyTo = sanitizeHeader(replyTo || mailer.replyTo, 254)
  const cleanText = String(text ?? '').replace(/\r\n/g, '\n')

  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return { status: 'failed', provider: mailer.provider, error: 'Invalid recipient email address.' }
  }
  if (!cleanSubject) {
    return { status: 'failed', provider: mailer.provider, error: 'Email subject cannot be empty.' }
  }

  if (mailer.provider === 'console') {
    const messageId = 'dryrun-' + randomUUID().slice(0, 12)
    console.log(
      `[ClubDesk Mailer · DRY-RUN] id=${messageId} campaign=${campaignId || '-'} to="${sanitizeHeader(toName, 80)}" <${cleanTo}> subject="${cleanSubject}" replyTo="${cleanReplyTo || '-'}"`
    )
    return { status: 'sent', provider: 'console', messageId }
  }

  const apiKey = String(process.env.RESEND_API_KEY || '').trim()
  if (!apiKey) {
    return { status: 'failed', provider: 'resend', error: 'RESEND_API_KEY is not configured on the server.' }
  }

  if (isTestDomain(cleanTo) && !mailer.allowTestDomain) {
    return {
      status: 'skipped',
      provider: 'resend',
      error: 'Skipped placeholder .test domain in live Resend mode.'
    }
  }

  const body = {
    from: mailer.from,
    to: [cleanTo],
    subject: cleanSubject,
    text: cleanText,
    html: buildHtmlEmail(cleanSubject, cleanText)
  }
  if (cleanReplyTo) body.reply_to = cleanReplyTo

  const headers = {
    Authorization: 'Bearer ' + apiKey,
    'Content-Type': 'application/json'
  }
  if (campaignId && recipientId !== undefined) {
    headers['Idempotency-Key'] = `clubdesk-${campaignId}-${recipientId}`
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const reason = payload?.message || payload?.error || `HTTP ${response.status}`
      return { status: 'failed', provider: 'resend', error: String(reason).slice(0, 300) }
    }
    return { status: 'sent', provider: 'resend', messageId: String(payload?.id || '') }
  } catch (error) {
    const message = error?.name === 'TimeoutError'
      ? 'Request to Resend timed out.'
      : String(error?.message || 'Network error while contacting Resend.')
    return { status: 'failed', provider: 'resend', error: message.slice(0, 300) }
  }
}
