const emailStatusLabels = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  sending: 'Sending',
  sent: 'Sent',
  partial: 'Partial',
  failed: 'Failed',
  cancelled: 'Cancelled',
  pending: 'Pending',
  skipped: 'Skipped'
}

const txCategoryLabels = {
  task_assigned: 'Task Assigned',
  task_deadline_changed: 'Task Deadline Changed',
  interview_scheduled: 'Interview Scheduled',
  interview_rescheduled: 'Interview Rescheduled',
  application_status: 'Application Status',
  event_registration: 'Event Registration',
  event_cancelled: 'Event Cancelled',
  event_rescheduled: 'Event Rescheduled',
  event_reminder_3d: 'Reminder (3d)',
  event_reminder_1d: 'Reminder (1d)',
  event_reminder_2h: 'Reminder (2h)',
  team_reminder_3d: 'Team Reminder (3d)',
  team_reminder_1d: 'Team Reminder (1d)',
  team_reminder_2h: 'Team Reminder (2h)'
}

const audienceLabels = [
  ['organizing_team', 'Organizing Team (Club Members)'],
  ['event_team', 'Event Task Team (Assigned Owners)'],
  ['event_participants', 'Event Participants (Registered)'],
  ['opportunity_applicants', 'Opportunity Applicants'],
  ['recruitment_team', 'Recruitment / Project Team'],
  ['all_students', 'All Registered Students'],
  ['manual', 'Manual Email List']
]

function selectEl(choices, value = '', ariaLabel = '') {
  const select = document.createElement('select')
  if (ariaLabel) select.setAttribute('aria-label', ariaLabel)
  for (const item of choices) {
    const [val, text] = Array.isArray(item) ? item : [item, item]
    const opt = document.createElement('option')
    opt.value = val
    opt.textContent = text
    select.append(opt)
  }
  select.value = String(value ?? '')
  return select
}

function formatDateTime(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.valueOf())) return String(iso)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date)
}

function toDateTimeLocalValue(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.valueOf())) return ''
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatStatusName(status) {
  return String(status || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function defaultDraft(audienceType = 'organizing_team') {
  return {
    editingCampaignId: null,
    audienceType,
    audienceRefId: '',
    audienceFilter: '',
    manualRecipients: '',
    selectedEmails: null,
    templateId: '',
    replyTo: '',
    subject: '',
    body: '',
    scheduledLocal: ''
  }
}

export function createEmailModule(ctx) {
  const { byId, node, button, field, api, canManage, setupEditor, closeEditor, report } = ctx

  let meta = null
  let campaignsData = { campaigns: [], stats: { total: 0, drafts: 0, scheduled: 0, sentEmails: 0, issues: 0 }, mailer: null }
  let txData = { emails: [], stats: { total: 0, pending: 0, sent: 0, failed: 0, skipped: 0, cancelled: 0 }, mailer: null }
  let activeTab = 'team'
  let draft = defaultDraft('organizing_team')
  let previewData = null
  let historyFilterCategory = ''
  let historyFilterStatus = ''

  function setNotice(message, isSuccess = true) {
    const el = byId('notice')
    el.textContent = message
    el.classList.toggle('success', isSuccess)
  }

  function effectiveSelectedEmails() {
    if (!Array.isArray(draft.selectedEmails)) return undefined
    if (previewData && draft.selectedEmails.length === previewData.recipients.length) return undefined
    return draft.selectedEmails
  }

  function currentPayload(mode) {
    const payload = {
      mode,
      audienceType: draft.audienceType,
      audienceRefId: draft.audienceRefId || null,
      audienceFilter: draft.audienceFilter || '',
      manualRecipients: draft.audienceType === 'manual' ? draft.manualRecipients : '',
      selectedEmails: effectiveSelectedEmails(),
      templateId: draft.templateId || null,
      replyTo: draft.replyTo || '',
      subject: draft.subject,
      body: draft.body
    }
    if (mode === 'schedule') {
      payload.scheduledFor = draft.scheduledLocal ? new Date(draft.scheduledLocal).toISOString() : ''
    }
    return payload
  }

  function defaultRefForAudience(type) {
    if (!meta) return ''
    if (type === 'event_team' || type === 'event_participants') return meta.events[0]?.id || ''
    if (type === 'opportunity_applicants') return meta.opportunities[0]?.id || ''
    if (type === 'recruitment_team') return meta.teams[0]?.id || ''
    return ''
  }

  async function refreshAll() {
    const [nextMeta, nextCampaigns, nextTx] = await Promise.all([
      api('emails/meta'),
      api('emails/campaigns'),
      api('emails/transactional?limit=200')
    ])
    meta = nextMeta
    campaignsData = nextCampaigns
    txData = nextTx
    if (!draft.audienceRefId && ['event_team', 'event_participants', 'opportunity_applicants', 'recruitment_team'].includes(draft.audienceType)) {
      draft.audienceRefId = defaultRefForAudience(draft.audienceType)
    }
    render()
  }

  function resetCompose(targetTab = 'compose', audienceType = 'organizing_team') {
    draft = defaultDraft(audienceType)
    if (['event_team', 'event_participants', 'opportunity_applicants', 'recruitment_team'].includes(audienceType)) {
      draft.audienceRefId = defaultRefForAudience(audienceType)
    }
    previewData = null
    activeTab = targetTab
    render()
  }

  async function loadCampaignIntoCompose(campaign) {
    draft = {
      editingCampaignId: campaign.id,
      audienceType: campaign.audience_type,
      audienceRefId: campaign.audience_ref_id || '',
      audienceFilter: campaign.audience_filter || '',
      manualRecipients: campaign.manual_recipients || '',
      selectedEmails: null,
      templateId: campaign.template_id || '',
      replyTo: campaign.reply_to || '',
      subject: campaign.subject || '',
      body: campaign.body || '',
      scheduledLocal: toDateTimeLocalValue(campaign.scheduled_for)
    }
    previewData = null
    activeTab = 'compose'
    render()
    setNotice('Loaded "' + campaign.subject + '" into Compose.')
  }

  async function openEmailRenderPreview() {
    try {
      const rendered = await api('emails/render-preview', {
        audienceType: draft.audienceType,
        audienceRefId: draft.audienceRefId || null,
        audienceFilter: draft.audienceFilter || '',
        manualRecipients: draft.manualRecipients,
        selectedEmails: effectiveSelectedEmails(),
        subject: draft.subject,
        body: draft.body
      })
      const metaBox = node('div', undefined, 'email-info-card')
      metaBox.append(
        node('small', `Sample recipient: ${rendered.sampleRecipient.name} <${rendered.sampleRecipient.email}>`),
        node('strong', 'Subject: ' + rendered.subject)
      )
      const bodyBox = node('div', undefined, 'task-description')
      bodyBox.append(node('p', rendered.text || '(Empty body)', 'email-body-preview'))
      const note = node('p', 'In live delivery, this message is formatted with the responsive Club Desk HTML template and includes a personal unsubscribe link.', 'muted-note')
      setupEditor('Email Preview', [metaBox, bodyBox, note])
    } catch (err) {
      report(err)
    }
  }

  async function openCampaignLogs(campaignId) {
    const { campaign, recipients } = await api('emails/campaigns/' + campaignId)
    const blocks = []

    const summary = node('div', undefined, 'email-log-summary')
    summary.append(
      node('span', emailStatusLabels[campaign.status] || campaign.status, 'pill ' + campaign.status),
      node('span', campaign.provider === 'resend' ? 'Resend Live' : 'Console Dry-Run', 'pill lavender'),
      node('small', campaign.audience_label || campaign.audience_type)
    )
    blocks.push(summary)

    const metaLines = [
      `Total: ${campaign.recipient_count} · Sent: ${campaign.sent_count} · Failed: ${campaign.failed_count} · Skipped: ${campaign.skipped_count}`,
      campaign.scheduled_for ? `Scheduled for: ${formatDateTime(campaign.scheduled_for)}` : '',
      campaign.sent_at ? `Sent at: ${formatDateTime(campaign.sent_at)}` : '',
      campaign.reply_to ? `Reply-To: ${campaign.reply_to}` : '',
      `Created by: ${campaign.creator_name || 'Admin'} · ${formatDateTime(campaign.created_at)}`
    ].filter(Boolean)
    for (const line of metaLines) blocks.push(node('p', line, 'muted-note'))
    if (campaign.last_error) {
      const errBox = node('div', undefined, 'task-review rejected')
      errBox.append(node('strong', 'Delivery note'), node('p', campaign.last_error))
      blocks.push(errBox)
    }

    const msgBox = node('div', undefined, 'task-description')
    msgBox.append(node('strong', campaign.subject), node('p', campaign.body, 'email-body-preview'))
    blocks.push(msgBox)

    const tableWrap = node('div', undefined, 'table-scroll email-log-table')
    const table = node('table')
    const thead = node('thead')
    const hrow = node('tr')
    for (const col of ['Recipient', 'Status', 'Delivery / Error', 'Time']) hrow.append(node('th', col))
    thead.append(hrow)
    const tbody = node('tbody')
    if (!recipients.length) {
      const tr = node('tr')
      const td = node('td', 'No recipients recorded.')
      td.colSpan = 4
      tr.append(td)
      tbody.append(tr)
    } else {
      for (const rec of recipients) {
        const tr = node('tr')
        const c1 = node('td')
        c1.append(node('strong', rec.name || rec.email), node('small', rec.email))
        const c2 = node('td')
        c2.append(node('span', emailStatusLabels[rec.status] || rec.status, 'pill ' + rec.status))
        if (rec.delivery_status && rec.delivery_status !== rec.status) {
          c2.append(node('small', ' ' + rec.delivery_status))
        }
        const c3 = node('td')
        c3.append(node('small', rec.error || rec.provider_message_id || '—'))
        const c4 = node('td', formatDateTime(rec.sent_at))
        tr.append(c1, c2, c3, c4)
        tbody.append(tr)
      }
    }
    table.append(thead, tbody)
    tableWrap.append(table)
    blocks.push(tableWrap)

    const actionRow = node('div', undefined, 'task-action-row')
    if (['partial', 'failed'].includes(campaign.status)) {
      actionRow.append(button('Retry Failed / Pending', async () => {
        try {
          await api('emails/campaigns/' + campaign.id + '/retry', {})
          setNotice('Retried failed/pending recipients for "' + campaign.subject + '".')
          closeEditor()
          await refreshAll()
        } catch (err) {
          report(err)
        }
      }, 'primary'))
    }
    if (['draft', 'scheduled'].includes(campaign.status)) {
      actionRow.append(button('Edit Campaign', () => {
        closeEditor()
        loadCampaignIntoCompose(campaign)
      }))
    }
    if (actionRow.childElementCount) blocks.push(actionRow)

    setupEditor('Campaign Delivery Log', blocks)
  }

  function openTemplateModal(existing = null) {
    setupEditor(existing ? 'Edit Template' : 'New Email Template', [
      field('Template name', 'name', { max: 100, value: existing?.name || '' }),
      field('Category', 'category', { max: 60, required: false, value: existing?.category || 'General' }),
      field('Subject line', 'subject', { max: 180, value: existing?.subject || '' }),
      field('Message body', 'body', { type: 'textarea', max: 15000, value: existing?.body || '' }),
      node('p', 'Available variables: ' + (meta?.variables || []).map(v => v.key).join(', '), 'muted-note')
    ], existing ? 'Save template' : 'Create template', async values => {
      const path = existing ? 'emails/templates/' + existing.id + '/edit' : 'emails/templates'
      await api(path, values)
      setNotice(existing ? 'Template updated.' : 'Template created.')
      closeEditor()
      await refreshAll()
    })
  }

  async function confirmAndSubmitCampaign(mode) {
    let preview
    try {
      preview = await api('emails/preview', {
        audienceType: draft.audienceType,
        audienceRefId: draft.audienceRefId || null,
        audienceFilter: draft.audienceFilter || '',
        manualRecipients: draft.manualRecipients,
        selectedEmails: effectiveSelectedEmails()
      })
    } catch (err) {
      report(err)
      return
    }

    if (mode !== 'draft' && preview.count === 0) {
      report(new Error('Select at least one valid recipient before sending or scheduling.'))
      return
    }
    if (mode === 'schedule') {
      if (!draft.scheduledLocal) {
        report(new Error('Choose a future date and time to schedule this email.'))
        return
      }
      const dt = new Date(draft.scheduledLocal)
      if (Number.isNaN(dt.valueOf()) || dt.valueOf() <= Date.now()) {
        report(new Error('Scheduled time must be in the future.'))
        return
      }
    }

    const perform = async () => {
      const isEdit = Boolean(draft.editingCampaignId)
      let res
      if (mode === 'send' && isEdit) {
        await api('emails/campaigns/' + draft.editingCampaignId + '/edit', currentPayload('draft'))
        res = await api('emails/campaigns/' + draft.editingCampaignId + '/send', {})
      } else if (isEdit && mode !== 'send') {
        res = await api('emails/campaigns/' + draft.editingCampaignId + '/edit', currentPayload(mode))
      } else {
        res = await api('emails/campaigns', currentPayload(mode))
      }

      const c = res.campaign
      if (mode === 'draft') {
        setNotice('Saved draft "' + c.subject + '".')
        activeTab = 'queue'
      } else if (mode === 'schedule') {
        setNotice('Scheduled "' + c.subject + '" for ' + formatDateTime(c.scheduled_for) + '.')
        activeTab = 'queue'
      } else {
        const suffix = c.provider === 'console' ? ' (Console Dry-Run)' : ''
        setNotice(`Processed "${c.subject}"${suffix}: ${c.sent_count} sent, ${c.failed_count} failed, ${c.skipped_count} skipped.`, c.failed_count === 0)
        activeTab = 'history'
      }
      draft = defaultDraft()
      previewData = null
      closeEditor()
      await refreshAll()
    }

    if (mode === 'draft') {
      try { await perform() } catch (err) { report(err) }
      return
    }

    const mailer = meta?.mailer
    const blocks = [
      node('p', `You are about to ${mode === 'send' ? 'send' : 'schedule'} "${draft.subject || '(No subject)'}" to ${preview.count} recipient(s) (${preview.label}).`),
      node('p', 'Delivery mode: ' + (mailer?.modeLabel || 'Console Dry-Run'), 'muted-note')
    ]
    if (mode === 'schedule') {
      blocks.push(node('p', 'Scheduled for: ' + formatDateTime(new Date(draft.scheduledLocal).toISOString()), 'muted-note'))
    }
    if (!mailer?.dryRun && preview.testDomainCount > 0 && !mailer?.allowTestDomain) {
      const warn = node('div', undefined, 'task-review submitted')
      warn.append(node('strong', `${preview.testDomainCount} placeholder .test address(es) will be skipped`), node('p', 'Live Resend mode automatically skips demo .test addresses unless EMAIL_ALLOW_TEST_DOMAIN=true.'))
      blocks.push(warn)
    }
    if (preview.invalid?.length) {
      const warn = node('div', undefined, 'task-review rejected')
      warn.append(node('strong', `${preview.invalid.length} invalid manual entry(s) ignored`), node('p', preview.invalid.slice(0, 5).join(', ')))
      blocks.push(warn)
    }

    setupEditor(
      mode === 'send' ? 'Confirm Send Email' : 'Confirm Schedule Email',
      blocks,
      mode === 'send' ? `Send to ${preview.count}` : 'Confirm Schedule',
      async () => { await perform() }
    )
  }

  function renderHeaderAndStats() {
    const mailer = meta?.mailer || campaignsData?.mailer
    const badge = byId('email-mode-badge')
    if (badge && mailer) {
      badge.textContent = mailer.modeLabel
      badge.className = 'pill ' + (mailer.dryRun ? 'lavender' : (mailer.realDeliveryReady ? 'approved' : 'blocked'))
    }
    const stats = campaignsData?.stats || { total: 0, drafts: 0, scheduled: 0, sentEmails: 0, issues: 0 }
    const txStats = txData?.stats || { total: 0, pending: 0, sent: 0, failed: 0 }
    byId('email-stat-total').textContent = String(stats.total + txStats.total)
    byId('email-stat-scheduled').textContent = String(stats.scheduled + txStats.pending)
    byId('email-stat-sent').textContent = String(stats.sentEmails + txStats.sent)
    byId('email-stat-issues').textContent = String(stats.issues + txStats.failed)
  }

  async function loadRecipientPreview() {
    previewData = await api('emails/preview', {
      audienceType: draft.audienceType,
      audienceRefId: draft.audienceRefId || null,
      audienceFilter: draft.audienceFilter || '',
      manualRecipients: draft.manualRecipients
    })
    draft.selectedEmails = previewData.recipients.map(r => r.email)
    render()
  }

  function renderComposePanel(container, heading, restrictedAudiences = null) {
    const panel = node('section', undefined, 'panel email-compose-panel')
    const top = node('div', undefined, 'panel-top')
    top.append(
      node('h2', draft.editingCampaignId ? 'Edit Email Campaign' : heading),
      button('Clear Form', () => resetCompose(activeTab, restrictedAudiences ? restrictedAudiences[0][0] : draft.audienceType), 'quiet')
    )
    panel.append(top)

    const bodyWrap = node('div', undefined, 'email-compose-grid')
    const formCol = node('div', undefined, 'email-form-col')

    const choices = restrictedAudiences || audienceLabels
    const audLabel = node('label', 'Recipient audience')
    const audSelect = selectEl(choices, draft.audienceType, 'Recipient audience')
    audSelect.addEventListener('change', () => {
      draft.audienceType = audSelect.value
      draft.audienceRefId = defaultRefForAudience(draft.audienceType)
      draft.audienceFilter = ''
      draft.selectedEmails = null
      previewData = null
      render()
    })
    audLabel.append(audSelect)
    formCol.append(audLabel)

    if (draft.audienceType === 'event_team') {
      const evLabel = node('label', 'Event')
      const evChoices = (meta?.events || []).map(ev => [ev.id, `${ev.title} (${ev.team_count} owners)`])
      const evSelect = selectEl(evChoices.length ? evChoices : [['', 'No events available']], draft.audienceRefId, 'Select event')
      evSelect.addEventListener('change', () => { draft.audienceRefId = evSelect.value; draft.selectedEmails = null; previewData = null })
      evLabel.append(evSelect)
      formCol.append(evLabel)
    } else if (draft.audienceType === 'event_participants') {
      const evLabel = node('label', 'Event')
      const evChoices = (meta?.events || []).map(ev => [ev.id, `${ev.title} (${ev.participant_count || 0} registered)`])
      const evSelect = selectEl(evChoices.length ? evChoices : [['', 'No events available']], draft.audienceRefId, 'Select event')
      evSelect.addEventListener('change', () => { draft.audienceRefId = evSelect.value; draft.selectedEmails = null; previewData = null })
      evLabel.append(evSelect)
      formCol.append(evLabel)
    } else if (draft.audienceType === 'opportunity_applicants') {
      const row = node('div', undefined, 'two-col')
      const oppLabel = node('label', 'Opportunity')
      const oppChoices = (meta?.opportunities || []).map(o => [o.id, `${o.title} (${o.applicant_count} applicants)`])
      const oppSelect = selectEl(oppChoices.length ? oppChoices : [['', 'No opportunities yet']], draft.audienceRefId, 'Select opportunity')
      oppSelect.addEventListener('change', () => { draft.audienceRefId = oppSelect.value; draft.selectedEmails = null; previewData = null })
      oppLabel.append(oppSelect)

      const stLabel = node('label', 'Applicant status filter')
      const stChoices = [['', 'All statuses'], ...(meta?.applicantStatuses || []).map(s => [s, formatStatusName(s)])]
      const stSelect = selectEl(stChoices, draft.audienceFilter, 'Applicant status filter')
      stSelect.addEventListener('change', () => { draft.audienceFilter = stSelect.value; draft.selectedEmails = null; previewData = null })
      stLabel.append(stSelect)

      row.append(oppLabel, stLabel)
      formCol.append(row)
    } else if (draft.audienceType === 'recruitment_team') {
      const teamLabel = node('label', 'Recruitment team')
      const teamChoices = (meta?.teams || []).map(t => [t.id, `${t.name} (${t.member_count} members)`])
      const teamSelect = selectEl(teamChoices.length ? teamChoices : [['', 'No teams created yet']], draft.audienceRefId, 'Select recruitment team')
      teamSelect.addEventListener('change', () => { draft.audienceRefId = teamSelect.value; draft.selectedEmails = null; previewData = null })
      teamLabel.append(teamSelect)
      formCol.append(teamLabel)
    } else if (draft.audienceType === 'manual') {
      const manLabel = node('label', 'Manual recipients (comma or newline separated: Name <email@domain.com> or email@domain.com)')
      const manInput = document.createElement('textarea')
      manInput.rows = 3
      manInput.placeholder = 'Aarav <aarav@college.edu>\npriya@college.edu'
      manInput.value = draft.manualRecipients
      manInput.addEventListener('input', () => { draft.manualRecipients = manInput.value; draft.selectedEmails = null })
      manLabel.append(manInput)
      formCol.append(manLabel)
    } else if (draft.audienceType === 'organizing_team') {
      formCol.append(node('p', `Targets all club organizing members with role ≠ Student (${meta?.counts?.organizingTeam ?? 0} account(s)).`, 'muted-note'))
    } else if (draft.audienceType === 'all_students') {
      formCol.append(node('p', `Targets all self-registered Student accounts (${meta?.counts?.allStudents ?? 0} account(s)).`, 'muted-note'))
    }

    const rowTpl = node('div', undefined, 'two-col')
    const tplLabel = node('label', 'Load template (optional)')
    const tplChoices = [['', '— Blank message —'], ...(meta?.templates || []).map(t => [t.id, `${t.name} (${t.category})`])]
    const tplSelect = selectEl(tplChoices, draft.templateId, 'Load template')
    tplSelect.addEventListener('change', () => {
      draft.templateId = tplSelect.value
      const chosen = (meta?.templates || []).find(t => t.id === tplSelect.value)
      if (chosen) {
        draft.subject = chosen.subject
        draft.body = chosen.body
        render()
      }
    })
    tplLabel.append(tplSelect)

    const replyLabel = node('label', 'Reply-To email (optional)')
    const replyInput = document.createElement('input')
    replyInput.type = 'email'
    replyInput.maxLength = 254
    replyInput.placeholder = meta?.mailer?.replyTo || 'secretary@yourclub.edu'
    replyInput.value = draft.replyTo
    replyInput.addEventListener('input', () => { draft.replyTo = replyInput.value })
    replyLabel.append(replyInput)
    rowTpl.append(tplLabel, replyLabel)
    formCol.append(rowTpl)

    const subjLabel = node('label', 'Subject')
    const subjInput = document.createElement('input')
    subjInput.type = 'text'
    subjInput.maxLength = 180
    subjInput.placeholder = 'Enter a clear email subject'
    subjInput.value = draft.subject
    subjInput.addEventListener('input', () => { draft.subject = subjInput.value })
    subjLabel.append(subjInput)
    formCol.append(subjLabel)

    const bodyLabel = node('label', 'Message body (plain text, safely formatted to HTML when sent)')
    const bodyInput = document.createElement('textarea')
    bodyInput.rows = 8
    bodyInput.maxLength = 15000
    bodyInput.placeholder = 'Hi {{first_name}},\n\nWrite your message here...'
    bodyInput.value = draft.body
    bodyInput.addEventListener('input', () => { draft.body = bodyInput.value })
    bodyLabel.append(bodyInput)
    formCol.append(bodyLabel)

    const varRow = node('div', undefined, 'email-var-row')
    varRow.append(node('small', 'Insert variable:'))
    for (const v of (meta?.variables || [])) {
      const chip = button(v.key, () => {
        const start = bodyInput.selectionStart ?? bodyInput.value.length
        const end = bodyInput.selectionEnd ?? start
        bodyInput.value = bodyInput.value.slice(0, start) + v.key + bodyInput.value.slice(end)
        draft.body = bodyInput.value
        bodyInput.focus()
        bodyInput.selectionStart = bodyInput.selectionEnd = start + v.key.length
      }, 'email-var-chip')
      chip.title = v.label
      varRow.append(chip)
    }
    formCol.append(varRow)

    const schedLabel = node('label', 'Schedule date & time (only used when clicking Schedule Email)')
    const schedInput = document.createElement('input')
    schedInput.type = 'datetime-local'
    schedInput.value = draft.scheduledLocal
    schedInput.addEventListener('input', () => { draft.scheduledLocal = schedInput.value })
    schedLabel.append(schedInput)
    formCol.append(schedLabel)

    const actionRow = node('div', undefined, 'opp-actions email-submit-row')
    actionRow.append(
      button('Load & Select Recipients', () => loadRecipientPreview().catch(report)),
      button('Preview Email', openEmailRenderPreview),
      button(draft.editingCampaignId ? 'Save Draft Changes' : 'Save Draft', () => confirmAndSubmitCampaign('draft')),
      button('Schedule Email', () => confirmAndSubmitCampaign('schedule')),
      button('Send Now', () => confirmAndSubmitCampaign('send'), 'primary')
    )
    formCol.append(actionRow)

    // Right: delivery mode + checkbox recipient selector
    const sideCol = node('aside', undefined, 'email-preview-col')
    const modeBox = node('div', undefined, 'email-info-card')
    const mailer = meta?.mailer
    modeBox.append(
      node('strong', 'Delivery mode: ' + (mailer?.modeLabel || 'Console Dry-Run')),
      node('p', mailer?.dryRun
        ? 'No real emails will be sent. Messages are logged safely to the server console and saved in Email History.'
        : (mailer?.realDeliveryReady
            ? 'Connected to Resend REST API. Emails are sent one-to-one with privacy-safe headers and unsubscribe links.'
            : 'Real delivery is NOT ready. Check RESEND_API_KEY and EMAIL_FROM on the server.'),
      'muted-note'),
      node('small', 'From: ' + (mailer?.from || 'Club Desk <onboarding@resend.dev>'))
    )
    if (mailer && !mailer.dryRun && mailer.isSandboxSender) {
      modeBox.append(node('small', 'Note: onboarding@resend.dev is a sandbox sender; verify a domain in Resend to send to arbitrary student emails.', 'task-blocker-line'))
    }
    sideCol.append(modeBox)

    const previewBox = node('div', undefined, 'email-info-card')
    const pHead = node('div', undefined, 'email-preview-head')
    pHead.append(node('strong', 'Recipients'))
    if (previewData?.recipients?.length) {
      const selCount = Array.isArray(draft.selectedEmails) ? draft.selectedEmails.length : previewData.recipients.length
      pHead.append(node('small', `${selCount}/${previewData.recipients.length} selected`))
    }
    previewBox.append(pHead)
    if (!previewData) {
      previewBox.append(node('p', 'Click "Load & Select Recipients" to inspect and individually pick who receives this email.', 'muted-note'))
    } else {
      previewBox.append(node('p', `${previewData.label} — ${previewData.count} matching recipient(s)`, 'opp-meta'))
      if (previewData.testDomainCount > 0) {
        previewBox.append(node('small', `${previewData.testDomainCount} address(es) use placeholder .test domains.`, 'muted-note'))
      }
      if (previewData.invalid?.length) {
        previewBox.append(node('p', 'Invalid entries ignored: ' + previewData.invalid.join(', '), 'task-blocker-line'))
      }
      if (!previewData.recipients.length) {
        previewBox.append(node('p', 'No matching recipients found.', 'muted-note'))
      } else {
        const bulkBar = node('div', undefined, 'opp-actions')
        bulkBar.append(
          button('Select All', () => { draft.selectedEmails = previewData.recipients.map(r => r.email); render() }, 'quiet'),
          button('Select None', () => { draft.selectedEmails = []; render() }, 'quiet')
        )
        previewBox.append(bulkBar)
        const selectedSet = new Set(Array.isArray(draft.selectedEmails) ? draft.selectedEmails : previewData.recipients.map(r => r.email))
        const list = node('ul', undefined, 'email-recipient-preview')
        for (const r of previewData.recipients) {
          const li = node('li')
          const lbl = node('label', undefined, 'email-recipient-check')
          const cb = document.createElement('input')
          cb.type = 'checkbox'
          cb.checked = selectedSet.has(r.email)
          cb.addEventListener('change', () => {
            const next = new Set(Array.isArray(draft.selectedEmails) ? draft.selectedEmails : previewData.recipients.map(x => x.email))
            if (cb.checked) next.add(r.email)
            else next.delete(r.email)
            draft.selectedEmails = [...next]
            const counter = previewBox.querySelector('.email-preview-head small')
            if (counter) counter.textContent = `${draft.selectedEmails.length}/${previewData.recipients.length} selected`
          })
          const info = node('span')
          info.append(node('strong', r.name || r.email), node('small', r.email + (r.role ? ' · ' + r.role : '') + (r.isTestDomain ? ' [.test]' : '')))
          lbl.append(cb, info)
          li.append(lbl)
          list.append(li)
        }
        previewBox.append(list)
        if (previewData.truncated) previewBox.append(node('small', 'Showing first 200 recipients.', 'muted-note'))
      }
    }
    sideCol.append(previewBox)

    bodyWrap.append(formCol, sideCol)
    panel.append(bodyWrap)
    container.append(panel)
  }

  function renderScheduledTab(container) {
    // 1. Scheduled campaigns & drafts
    const panel = node('section', undefined, 'panel dash-section')
    const top = node('div', undefined, 'panel-top')
    top.append(
      node('h2', 'Scheduled Campaigns & Drafts'),
      button('Refresh Queue', () => refreshAll().catch(report), 'quiet')
    )
    panel.append(top)

    const queued = (campaignsData?.campaigns || []).filter(c => ['scheduled', 'draft', 'sending'].includes(c.status))
    const list = node('ul', undefined, 'records')
    if (!queued.length) {
      list.append(node('li', 'No scheduled campaigns or drafts right now.'))
    } else {
      for (const c of queued) {
        const li = node('li', undefined, 'dash-item email-list-item')
        const info = node('div')
        info.append(
          node('strong', c.subject),
          node('p', `${c.audience_label} · ${c.recipient_count} recipient(s) · By ${c.creator_name}`),
          node('small', c.status === 'scheduled'
            ? 'Scheduled for ' + formatDateTime(c.scheduled_for)
            : (c.status === 'sending' ? 'Currently sending…' : 'Saved draft · ' + formatDateTime(c.updated_at)))
        )
        const right = node('div', undefined, 'opp-actions')
        right.append(node('span', emailStatusLabels[c.status] || c.status, 'pill ' + c.status))
        if (['draft', 'scheduled'].includes(c.status)) {
          right.append(
            button('Edit', () => loadCampaignIntoCompose(c), 'quiet'),
            button('Send Now', async () => {
              setupEditor('Send Campaign Now', [
                node('p', `Send "${c.subject}" immediately to ${c.recipient_count} recipient(s)?`),
                node('p', 'Delivery mode: ' + (meta?.mailer?.modeLabel || 'Console Dry-Run'), 'muted-note')
              ], 'Send Now', async () => {
                await api('emails/campaigns/' + c.id + '/send', {})
                setNotice('Sent "' + c.subject + '".')
                closeEditor()
                activeTab = 'history'
                await refreshAll()
              })
            }, 'primary quiet')
          )
        }
        if (c.status === 'scheduled') {
          right.append(button('Cancel', async () => {
            try {
              await api('emails/campaigns/' + c.id + '/cancel', {})
              setNotice('Cancelled scheduled campaign "' + c.subject + '".')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'danger quiet'))
        }
        if (c.status === 'draft') {
          right.append(button('Delete', async () => {
            try {
              await api('emails/campaigns/' + c.id + '/delete', {})
              setNotice('Deleted draft "' + c.subject + '".')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'danger quiet'))
        }
        li.append(info, right)
        list.append(li)
      }
    }
    panel.append(list)
    container.append(panel)

    // 2. Upcoming automated reminders & queued transactional emails
    const autoPanel = node('section', undefined, 'panel')
    autoPanel.append(Object.assign(node('div', undefined, 'panel-top'), {}))
    autoPanel.firstChild.append(node('h2', 'Automated Queue & Upcoming Event Reminders'))
    const pendingTx = (txData?.emails || []).filter(e => ['pending', 'sending'].includes(e.status))
    const txList = node('ul', undefined, 'records')
    if (!pendingTx.length) {
      txList.append(node('li', 'No pending automated reminders or transactional emails.'))
    } else {
      for (const e of pendingTx) {
        const li = node('li', undefined, 'dash-item email-list-item')
        const info = node('div')
        info.append(
          node('strong', e.subject),
          node('p', `${txCategoryLabels[e.category] || e.category} · ${e.recipient_name || e.recipient_email} <${e.recipient_email}>`),
          node('small', e.scheduled_for ? 'Scheduled for ' + formatDateTime(e.scheduled_for) : (e.next_retry_at ? 'Retry scheduled for ' + formatDateTime(e.next_retry_at) : 'Queued for immediate delivery'))
        )
        const right = node('div', undefined, 'opp-actions')
        right.append(node('span', emailStatusLabels[e.status] || e.status, 'pill ' + e.status))
        if (e.attempts > 0) right.append(node('small', `Attempts: ${e.attempts}/${e.max_attempts}`))
        if (e.status === 'pending') {
          right.append(button('Cancel', async () => {
            try {
              await api('emails/transactional/' + e.id + '/cancel', {})
              setNotice('Cancelled scheduled reminder.')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'danger quiet'))
        }
        li.append(info, right)
        txList.append(li)
      }
    }
    autoPanel.append(txList)
    container.append(autoPanel)
  }

  function renderHistoryTab(container) {
    // 1. Bulk campaigns history
    const panel = node('section', undefined, 'panel dash-section')
    const top = node('div', undefined, 'panel-top')
    top.append(
      node('h2', 'Campaign History & Delivery Logs'),
      button('Refresh Logs', () => refreshAll().catch(report), 'quiet')
    )
    panel.append(top)

    const items = (campaignsData?.campaigns || []).filter(c => !['draft', 'scheduled'].includes(c.status))
    const tableWrap = node('div', undefined, 'table-scroll')
    const table = node('table')
    const thead = node('thead')
    const hrow = node('tr')
    for (const col of ['Subject', 'Audience', 'Mode', 'Status', 'Delivery', 'Actions']) hrow.append(node('th', col))
    thead.append(hrow)
    const tbody = node('tbody')

    if (!items.length) {
      const tr = node('tr')
      const td = node('td', 'No email campaigns sent yet.')
      td.colSpan = 6
      tr.append(td)
      tbody.append(tr)
    } else {
      for (const c of items) {
        const tr = node('tr')
        const c1 = node('td')
        c1.append(node('strong', c.subject), node('small', formatDateTime(c.sent_at || c.updated_at)))
        const c2 = node('td', c.audience_label || c.audience_type)
        const c3 = node('td')
        c3.append(node('span', c.provider === 'resend' ? 'Resend' : 'Dry-Run', 'pill lavender'))
        const c4 = node('td')
        c4.append(node('span', emailStatusLabels[c.status] || c.status, 'pill ' + c.status))
        const c5 = node('td', `${c.sent_count}/${c.recipient_count} sent` + (c.failed_count ? ` · ${c.failed_count} failed` : '') + (c.skipped_count ? ` · ${c.skipped_count} skipped` : ''))
        const c6 = node('td')
        const acts = node('div', undefined, 'opp-actions')
        acts.append(button('View Logs', () => openCampaignLogs(c.id).catch(report), 'quiet'))
        if (['partial', 'failed'].includes(c.status)) {
          acts.append(button('Retry Failed', async () => {
            try {
              await api('emails/campaigns/' + c.id + '/retry', {})
              setNotice('Retried failed recipients for "' + c.subject + '".')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'primary quiet'))
        }
        if (c.status === 'cancelled') {
          acts.append(button('Delete', async () => {
            try {
              await api('emails/campaigns/' + c.id + '/delete', {})
              setNotice('Deleted cancelled campaign.')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'danger quiet'))
        }
        c6.append(acts)
        tr.append(c1, c2, c3, c4, c5, c6)
        tbody.append(tr)
      }
    }
    table.append(thead, tbody)
    tableWrap.append(table)
    panel.append(tableWrap)
    container.append(panel)

    // 2. Transactional & automated email history
    const txPanel = node('section', undefined, 'panel')
    const txTop = node('div', undefined, 'panel-top')
    txTop.append(node('h2', 'Transactional & Automated Email Log'))
    const filters = node('div', undefined, 'filters')
    const catSelect = selectEl([
      ['', 'All categories'],
      ...Object.entries(txCategoryLabels)
    ], historyFilterCategory, 'Filter transactional emails by category')
    catSelect.addEventListener('change', () => { historyFilterCategory = catSelect.value; render() })
    const stSelect = selectEl([
      ['', 'All statuses'],
      ['sent', 'Sent'],
      ['pending', 'Pending'],
      ['failed', 'Failed'],
      ['skipped', 'Skipped'],
      ['cancelled', 'Cancelled']
    ], historyFilterStatus, 'Filter transactional emails by status')
    stSelect.addEventListener('change', () => { historyFilterStatus = stSelect.value; render() })
    filters.append(catSelect, stSelect)
    txTop.append(filters)
    txPanel.append(txTop)

    const txRows = (txData?.emails || []).filter(e => {
      if (historyFilterCategory && e.category !== historyFilterCategory) return false
      if (historyFilterStatus && e.status !== historyFilterStatus) return false
      return true
    })
    const txWrap = node('div', undefined, 'table-scroll')
    const txTable = node('table')
    const txHead = node('thead')
    const txHr = node('tr')
    for (const col of ['Type & Subject', 'Recipient', 'Status', 'Attempts / Info', 'Actions']) txHr.append(node('th', col))
    txHead.append(txHr)
    const txBody = node('tbody')
    if (!txRows.length) {
      const tr = node('tr')
      const td = node('td', 'No transactional emails match these filters.')
      td.colSpan = 5
      tr.append(td)
      txBody.append(tr)
    } else {
      for (const e of txRows) {
        const tr = node('tr')
        const c1 = node('td')
        c1.append(
          node('strong', e.subject),
          node('small', (txCategoryLabels[e.category] || e.category) + ' · ' + formatDateTime(e.sent_at || e.scheduled_for || e.created_at))
        )
        const c2 = node('td')
        c2.append(node('strong', e.recipient_name || 'Recipient'), node('small', e.recipient_email))
        const c3 = node('td')
        c3.append(node('span', emailStatusLabels[e.status] || e.status, 'pill ' + e.status))
        if (e.delivery_status && e.delivery_status !== e.status) {
          c3.append(node('small', ' ' + e.delivery_status))
        }
        const c4 = node('td')
        c4.append(node('small', `${e.attempts}/${e.max_attempts}` + (e.last_error ? ' · ' + e.last_error : (e.provider_message_id ? ' · ' + e.provider_message_id : ''))))
        const c5 = node('td')
        const acts = node('div', undefined, 'opp-actions')
        if (['failed', 'skipped'].includes(e.status)) {
          acts.append(button('Retry', async () => {
            try {
              await api('emails/transactional/' + e.id + '/retry', {})
              setNotice('Retried email "' + e.subject + '".')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'primary quiet'))
        }
        if (e.provider === 'resend' && e.provider_message_id) {
          acts.append(button('Check Status', async () => {
            try {
              const res = await api('emails/transactional/' + e.id + '/refresh-status', {})
              setNotice(res.updated ? 'Updated delivery status.' : (res.message || 'No status update available.'), Boolean(res.updated))
              await refreshAll()
            } catch (err) { report(err) }
          }, 'quiet'))
        }
        if (e.status === 'pending') {
          acts.append(button('Cancel', async () => {
            try {
              await api('emails/transactional/' + e.id + '/cancel', {})
              setNotice('Cancelled email.')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'danger quiet'))
        }
        c5.append(acts)
        tr.append(c1, c2, c3, c4, c5)
        txBody.append(tr)
      }
    }
    txTable.append(txHead, txBody)
    txWrap.append(txTable)
    txPanel.append(txWrap)
    container.append(txPanel)
  }

  function renderTemplatesTab(container) {
    const panel = node('section', undefined, 'panel')
    const top = node('div', undefined, 'panel-top')
    top.append(
      node('h2', 'Email Templates'),
      button('+ New Template', () => openTemplateModal(null), 'primary quiet')
    )
    panel.append(top)

    const templates = meta?.templates || []
    const list = node('ul', undefined, 'records')
    if (!templates.length) {
      list.append(node('li', 'No templates saved yet.'))
    } else {
      for (const t of templates) {
        const li = node('li', undefined, 'dash-item email-list-item')
        const info = node('div')
        info.append(
          node('strong', t.name),
          node('p', `Subject: ${t.subject}`),
          node('small', `${t.category} · Updated ${formatDateTime(t.updated_at)}`)
        )
        const right = node('div', undefined, 'opp-actions')
        right.append(
          button('Use in Compose', () => {
            draft.templateId = t.id
            draft.subject = t.subject
            draft.body = t.body
            activeTab = 'compose'
            render()
          }, 'primary quiet'),
          button('Preview', async () => {
            try {
              const rendered = await api('emails/render-preview', { subject: t.subject, body: t.body })
              const box = node('div', undefined, 'task-description')
              box.append(node('strong', rendered.subject), node('p', rendered.text, 'email-body-preview'))
              setupEditor('Template Preview · ' + t.name, [box])
            } catch (err) { report(err) }
          }, 'quiet'),
          button('Edit', () => openTemplateModal(t), 'quiet'),
          button('Delete', async () => {
            try {
              await api('emails/templates/' + t.id + '/delete', {})
              if (draft.templateId === t.id) draft.templateId = ''
              setNotice('Deleted template "' + t.name + '".')
              await refreshAll()
            } catch (err) { report(err) }
          }, 'danger quiet')
        )
        li.append(info, right)
        list.append(li)
      }
    }
    panel.append(list)
    container.append(panel)
  }

  function render() {
    if (!canManage()) return
    renderHeaderAndStats()
    const container = byId('emails-content')
    if (!container) return
    container.replaceChildren()

    const campaigns = campaignsData?.campaigns || []
    const queueCount = campaigns.filter(c => ['scheduled', 'draft', 'sending'].includes(c.status)).length +
      (txData?.emails || []).filter(e => ['pending', 'sending'].includes(e.status)).length
    const historyCount = campaigns.filter(c => !['draft', 'scheduled'].includes(c.status)).length +
      (txData?.emails || []).length
    const tplCount = (meta?.templates || []).length

    const tabs = node('div', undefined, 'sel-tabs')
    for (const [key, lbl] of [
      ['team', 'Team Emails'],
      ['participants', 'Event Participant Emails'],
      ['compose', 'Compose (All Audiences)'],
      ['queue', `Scheduled Emails (${queueCount})`],
      ['history', `Email History (${historyCount})`],
      ['templates', `Email Templates (${tplCount})`]
    ]) {
      const btn = button(lbl, () => {
        activeTab = key
        if (key === 'team' && !['organizing_team', 'event_team', 'recruitment_team'].includes(draft.audienceType)) {
          draft.audienceType = 'organizing_team'
          draft.audienceRefId = ''
          draft.selectedEmails = null
          previewData = null
        } else if (key === 'participants' && draft.audienceType !== 'event_participants') {
          draft.audienceType = 'event_participants'
          draft.audienceRefId = defaultRefForAudience('event_participants')
          draft.selectedEmails = null
          previewData = null
        }
        render()
      })
      btn.setAttribute('aria-pressed', String(activeTab === key))
      tabs.append(btn)
    }
    container.append(tabs)

    if (activeTab === 'team') {
      renderComposePanel(container, 'Team Emails', [
        ['organizing_team', 'Organizing Team (Club Members)'],
        ['event_team', 'Event Task Team (Assigned Owners)'],
        ['recruitment_team', 'Recruitment / Project Team']
      ])
    } else if (activeTab === 'participants') {
      renderComposePanel(container, 'Event Participant Emails', [
        ['event_participants', 'Event Participants (Registered)']
      ])
    } else if (activeTab === 'compose') {
      renderComposePanel(container, 'Compose Email')
    } else if (activeTab === 'queue') {
      renderScheduledTab(container)
    } else if (activeTab === 'history') {
      renderHistoryTab(container)
    } else {
      renderTemplatesTab(container)
    }
  }

  const newBtn = byId('email-new-btn')
  if (newBtn) newBtn.addEventListener('click', () => resetCompose('compose', 'organizing_team'))

  return {
    openEmailCenter: refreshAll,
    resetCompose
  }
}
