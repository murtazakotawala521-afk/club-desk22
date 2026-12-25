import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'

const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const REQUEST_TIMEOUT_MS = 15000
export const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/

export function sanitizeHeader(value, maxLength = 254) {
  return String(value ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

export function isValidEmail(email) {
  const clean = sanitizeHeader(email, 254).toLowerCase()
  return Boolean(clean && clean.length <= 254 && EMAIL_RE.test(clean))
}

export function normalizeEmail(email) {
  return sanitizeHeader(email, 254).toLowerCase()
}

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeHttpUrl(url) {
  const raw = String(url || '').trim()
  if (!raw) return ''
  try {
    const parsed = new URL(raw)
    if (!['http:', 'https:'].includes(parsed.protocol)) return ''
    return parsed.toString()
  } catch {
    return ''
  }
}

export function getAppBaseUrl() {
  const raw = String(process.env.APP_BASE_URL || '').trim()
  const safe = safeHttpUrl(raw)
  if (safe) return safe.replace(/\/+$/, '')
  const port = Number(process.env.PORT || 3000)
  return `http://127.0.0.1:${Number.isFinite(port) && port > 0 ? port : 3000}`
}

/**
 * Builds a clean, responsive, XSS-safe HTML email matching Club Desk styling.
 */
export function buildHtmlEmail(subject, text, options = {}) {
  const safeSubject = escapeHtml(options.heading || subject)
  const badge = options.badge ? escapeHtml(options.badge) : ''
  const details = Array.isArray(options.details) ? options.details.filter(d => d && d.label && d.value !== undefined && d.value !== '') : []
  const ctaUrl = safeHttpUrl(options.ctaUrl)
  const ctaLabel = escapeHtml(options.ctaLabel || 'Open Club Desk')
  const unsubscribeUrl = safeHttpUrl(options.unsubscribeUrl)
  const footerNote = escapeHtml(options.footerNote || 'Sent by Club Desk · Campus Circle Event & Opportunity Platform.')

  const paragraphs = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .filter(block => block.trim() !== '')
    .map(block => '<p style="margin:0 0 14px;line-height:1.62;color:#1E293B;font-size:15px;">' + escapeHtml(block).replace(/\n/g, '<br>') + '</p>')
    .join('')

  const detailRows = details.length
    ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:16px 0 20px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
        ${details.map(d => {
          const valStr = String(d.value)
          const linkUrl = safeHttpUrl(d.url)
          const renderedValue = linkUrl
            ? `<a href="${escapeHtml(linkUrl)}" style="color:#5847D4;text-decoration:underline;">${escapeHtml(valStr)}</a>`
            : escapeHtml(valStr)
          return `<tr>
            <td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-size:13px;font-weight:600;color:#64748B;width:34%;vertical-align:top;">${escapeHtml(d.label)}</td>
            <td style="padding:10px 14px;border-bottom:1px solid #E2E8F0;font-size:14px;color:#0F172A;vertical-align:top;word-break:break-word;">${renderedValue}</td>
          </tr>`
        }).join('')}
      </table>`
    : ''

  const badgeHtml = badge
    ? `<div style="display:inline-block;margin-bottom:10px;padding:4px 10px;border-radius:999px;background:#F1EEFF;color:#5847D4;font-size:12px;font-weight:700;letter-spacing:0.02em;">${badge}</div>`
    : ''

  const ctaHtml = ctaUrl
    ? `<div style="margin:22px 0 8px;">
        <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:11px 20px;border-radius:9px;background:#6D5CE8;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;">${ctaLabel}</a>
      </div>`
    : ''

  const unsubHtml = unsubscribeUrl
    ? `<div style="margin-top:8px;">
        <a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748B;text-decoration:underline;font-size:12px;">Manage email preferences or unsubscribe</a>
      </div>`
    : ''

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeSubject}</title></head>
<body style="margin:0;padding:24px 12px;background:#F8FAFC;font-family:Inter,'Segoe UI',system-ui,-apple-system,sans-serif;color:#1E293B;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
    <div style="background:#111827;color:#FFFFFF;padding:18px 24px;">
      <strong style="font-size:16px;letter-spacing:-0.02em;">&#10035; Club Desk</strong>
    </div>
    <div style="padding:24px;">
      ${badgeHtml}
      ${options.heading ? `<h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:#0F172A;letter-spacing:-0.02em;">${escapeHtml(options.heading)}</h1>` : ''}
      ${paragraphs}
      ${detailRows}
      ${ctaHtml}
    </div>
    <div style="padding:14px 24px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;line-height:1.5;">
      ${footerNote}
      ${unsubHtml}
    </div>
  </div>
</body>
</html>`
}

export function isTestDomain(email) {
  const lower = normalizeEmail(email)
  const domain = lower.split('@')[1] || ''
  return domain === 'test' || domain.endsWith('.test') || domain === 'example.test' || domain.endsWith('.local') || domain === 'invalid' || domain.endsWith('.invalid')
}

function parseBoolEnv(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null
  const lower = String(value).trim().toLowerCase()
  if (['true', '1', 'yes', 'on'].includes(lower)) return true
  if (['false', '0', 'no', 'off'].includes(lower)) return false
  return null
}

function extractSenderEmail(fromHeader) {
  const angle = String(fromHeader || '').match(/<([^>]+)>/)
  return normalizeEmail(angle ? angle[1] : fromHeader)
}

function isPlaceholderApiKey(key) {
  const trimmed = String(key || '').trim()
  if (!trimmed) return true
  return trimmed === 'your_resend_api_key_here' || trimmed.startsWith('replace_with_')
}

/**
 * Resolves current email delivery mode safely.
 * Dry-run is the default in development unless explicitly disabled with EMAIL_DRY_RUN=false
 * (or EMAIL_PROVIDER=resend when EMAIL_DRY_RUN is unset in production).
 * Never returns the API key value.
 */
export function getMailerStatus() {
  const nodeEnv = String(process.env.NODE_ENV || 'development').trim().toLowerCase()
  const isDev = nodeEnv !== 'production'
  const explicitDryRun = parseBoolEnv(process.env.EMAIL_DRY_RUN)
  const explicitProvider = String(process.env.EMAIL_PROVIDER || '').trim().toLowerCase()
  const rawApiKey = String(process.env.RESEND_API_KEY || '').trim()
  const hasApiKey = !isPlaceholderApiKey(rawApiKey)

  let dryRun
  if (explicitDryRun !== null) {
    dryRun = explicitDryRun
  } else if (explicitProvider === 'console') {
    dryRun = true
  } else if (explicitProvider === 'resend' && !isDev) {
    dryRun = false
  } else if (explicitProvider === 'resend' && isDev) {
    // Respect explicit EMAIL_PROVIDER=resend only if API key is present; otherwise stay safe.
    dryRun = !hasApiKey
  } else {
    // Safe default: dry-run in development; live only in production with a real API key.
    dryRun = isDev || !hasApiKey
  }

  const provider = dryRun ? 'console' : 'resend'
  const from = sanitizeHeader(process.env.EMAIL_FROM || 'Club Desk <onboarding@resend.dev>', 180)
  const senderEmail = extractSenderEmail(from)
  const isSandboxSender = !senderEmail || senderEmail === 'onboarding@resend.dev' || senderEmail.endsWith('@resend.dev')
  const validSender = isValidEmail(senderEmail)
  const replyTo = sanitizeHeader(process.env.EMAIL_REPLY_TO || '', 254)
  const allowTestDomain = parseBoolEnv(process.env.EMAIL_ALLOW_TEST_DOMAIN) === true
  const configured = dryRun ? true : (hasApiKey && validSender)
  const webhookConfigured = Boolean(String(process.env.RESEND_WEBHOOK_SECRET || '').trim() && !String(process.env.RESEND_WEBHOOK_SECRET || '').trim().startsWith('replace_with_'))

  let modeLabel
  if (dryRun) {
    modeLabel = 'Console Dry-Run'
  } else if (!hasApiKey) {
    modeLabel = 'Resend (API key missing)'
  } else if (!validSender) {
    modeLabel = 'Resend (Invalid EMAIL_FROM)'
  } else if (isSandboxSender) {
    modeLabel = 'Resend Live (Sandbox Sender)'
  } else {
    modeLabel = 'Resend Live API'
  }

  return {
    provider,
    configured,
    dryRun,
    hasApiKey,
    realDeliveryReady: !dryRun && hasApiKey && validSender,
    from,
    senderEmail,
    validSender,
    isSandboxSender,
    replyTo,
    allowTestDomain,
    webhookConfigured,
    nodeEnv,
    modeLabel
  }
}

export async function sendSingleEmail({
  to,
  toName,
  subject,
  text,
  html,
  replyTo,
  campaignId,
  recipientId,
  idempotencyKey,
  unsubscribeUrl,
  tags
}) {
  const mailer = getMailerStatus()
  const cleanTo = normalizeEmail(to)
  const cleanSubject = sanitizeHeader(subject, 180)
  const cleanReplyTo = sanitizeHeader(replyTo || mailer.replyTo, 254)
  const cleanText = String(text ?? '').replace(/\r\n/g, '\n')
  const cleanUnsub = safeHttpUrl(unsubscribeUrl)

  if (!isValidEmail(cleanTo)) {
    return {
      status: 'failed',
      provider: mailer.provider,
      deliveryStatus: 'invalid_email',
      retryable: false,
      error: 'Invalid recipient email address.'
    }
  }
  if (!cleanSubject) {
    return {
      status: 'failed',
      provider: mailer.provider,
      deliveryStatus: 'invalid_subject',
      retryable: false,
      error: 'Email subject cannot be empty.'
    }
  }
  if (cleanReplyTo && !isValidEmail(cleanReplyTo)) {
    return {
      status: 'failed',
      provider: mailer.provider,
      deliveryStatus: 'invalid_reply_to',
      retryable: false,
      error: 'Invalid reply-to email address.'
    }
  }

  if (mailer.dryRun) {
    const messageId = 'dryrun-' + randomUUID().slice(0, 12)
    console.log(
      `[ClubDesk Mailer · DRY-RUN] id=${messageId} ref=${campaignId || idempotencyKey || '-'} to="${sanitizeHeader(toName, 80)}" <${cleanTo}> subject="${cleanSubject}" replyTo="${cleanReplyTo || '-'}"`
    )
    return {
      status: 'sent',
      provider: 'console',
      deliveryStatus: 'dry_run',
      retryable: false,
      messageId
    }
  }

  const apiKey = String(process.env.RESEND_API_KEY || '').trim()
  if (isPlaceholderApiKey(apiKey)) {
    return {
      status: 'failed',
      provider: 'resend',
      deliveryStatus: 'config_error',
      retryable: false,
      error: 'RESEND_API_KEY is not configured on the server.'
    }
  }
  if (!mailer.validSender) {
    return {
      status: 'failed',
      provider: 'resend',
      deliveryStatus: 'config_error',
      retryable: false,
      error: 'EMAIL_FROM is missing or not a valid email address.'
    }
  }

  if (isTestDomain(cleanTo) && !mailer.allowTestDomain) {
    return {
      status: 'skipped',
      provider: 'resend',
      deliveryStatus: 'skipped_test_domain',
      retryable: false,
      error: 'Skipped placeholder .test/.local domain in live Resend mode.'
    }
  }

  // Strictly one-to-one delivery: never place multiple student emails in "to" or "cc".
  const body = {
    from: mailer.from,
    to: [cleanTo],
    subject: cleanSubject,
    text: cleanText,
    html: html || buildHtmlEmail(cleanSubject, cleanText, { unsubscribeUrl: cleanUnsub })
  }
  if (cleanReplyTo) body.reply_to = cleanReplyTo
  if (cleanUnsub) {
    body.headers = {
      'List-Unsubscribe': `<${cleanUnsub}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    }
  }
  if (Array.isArray(tags) && tags.length) {
    body.tags = tags.slice(0, 5).map(t => ({
      name: String(t.name || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64),
      value: String(t.value || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)
    })).filter(t => t.name && t.value)
  }

  const headers = {
    Authorization: 'Bearer ' + apiKey,
    'Content-Type': 'application/json'
  }
  const idem = idempotencyKey || (campaignId && recipientId !== undefined ? `clubdesk-${campaignId}-${recipientId}` : '')
  if (idem) headers['Idempotency-Key'] = String(idem).slice(0, 250)

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const reason = payload?.message || payload?.error?.message || payload?.error || `HTTP ${response.status}`
      const safeReason = String(reason).replace(apiKey, '[REDACTED]').slice(0, 300)
      const retryable = response.status === 429 || response.status >= 500
      return {
        status: 'failed',
        provider: 'resend',
        deliveryStatus: 'failed',
        retryable,
        httpStatus: response.status,
        error: safeReason
      }
    }
    return {
      status: 'sent',
      provider: 'resend',
      deliveryStatus: 'sent',
      retryable: false,
      messageId: String(payload?.id || '')
    }
  } catch (error) {
    const message = error?.name === 'TimeoutError'
      ? 'Request to Resend timed out.'
      : String(error?.message || 'Network error while contacting Resend.').replace(apiKey, '[REDACTED]')
    return {
      status: 'failed',
      provider: 'resend',
      deliveryStatus: 'failed',
      retryable: true,
      error: message.slice(0, 300)
    }
  }
}

/**
 * Fetches latest delivery status from Resend API for a previously sent email.
 */
export async function fetchResendDeliveryStatus(messageId) {
  const cleanId = sanitizeHeader(messageId, 120)
  if (!cleanId || cleanId.startsWith('dryrun-')) {
    return { ok: false, error: 'No live Resend message ID available for this email.' }
  }
  const apiKey = String(process.env.RESEND_API_KEY || '').trim()
  if (isPlaceholderApiKey(apiKey)) {
    return { ok: false, error: 'RESEND_API_KEY is not configured on the server.' }
  }
  try {
    const response = await fetch(`${RESEND_ENDPOINT}/${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + apiKey },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const reason = payload?.message || payload?.error || `HTTP ${response.status}`
      return { ok: false, error: String(reason).replace(apiKey, '[REDACTED]').slice(0, 240) }
    }
    return { ok: true, deliveryStatus: String(payload?.last_event || 'sent').toLowerCase(), raw: { id: payload?.id, last_event: payload?.last_event } }
  } catch (error) {
    return { ok: false, error: String(error?.message || 'Unable to query Resend status.').replace(apiKey, '[REDACTED]').slice(0, 240) }
  }
}

/**
 * Verifies Resend (Svix) webhook signature using HMAC-SHA256 + timingSafeEqual.
 */
export function verifyResendWebhookSignature(rawBody, headers = {}, secret = process.env.RESEND_WEBHOOK_SECRET) {
  const cleanSecret = String(secret || '').trim()
  if (!cleanSecret || cleanSecret.startsWith('replace_with_')) return false
  const svixId = headers['svix-id'] || headers['webhook-id']
  const svixTimestamp = headers['svix-timestamp'] || headers['webhook-timestamp']
  const svixSignature = headers['svix-signature'] || headers['webhook-signature']
  if (!svixId || !svixTimestamp || !svixSignature) return false

  // Reject stale timestamps (> 5 minutes skew) to prevent replay attacks.
  const tsNum = Number(svixTimestamp)
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) return false

  const secretBytes = cleanSecret.startsWith('whsec_')
    ? Buffer.from(cleanSecret.slice(6), 'base64')
    : Buffer.from(cleanSecret, 'utf8')
  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`
  const expected = createHmac('sha256', secretBytes).update(signedContent).digest('base64')
  const expectedBuf = Buffer.from(expected, 'utf8')

  const candidates = String(svixSignature).split(' ').map(part => part.split(',')[1]).filter(Boolean)
  for (const sig of candidates) {
    const sigBuf = Buffer.from(sig, 'utf8')
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      return true
    }
  }
  return false
}
