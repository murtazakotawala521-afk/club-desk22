const WELCOME_TEXT = [
  "Hi! I'm your Club Desk Assistant. I can guide you through events, registrations, tasks, interviews, recruitment, and emails.",
  '',
  'What would you like help with?'
].join('\n')

const QUICK_PROMPTS = [
  'How do I create an event?',
  'How do I assign a task?',
  'How do I register for an event?',
  'How do I schedule an interview?',
  'How do I send emails?',
  'Where can I see my activity?'
]

const MAX_QUESTION_LENGTH = 500

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function createSvgIcon(paths, size = 18) {
  const svgNS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  for (const d of paths) {
    const p = document.createElementNS(svgNS, 'path')
    p.setAttribute('d', d)
    svg.append(p)
  }
  return svg
}

/**
 * Safely splits plain-text assistant replies into paragraphs and numbered lists.
 * Uses DOM textContent only — never injects raw HTML.
 */
export function renderSafeMessageContent(container, text) {
  container.replaceChildren()
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n')
  let listEl = null

  const flushList = () => {
    if (listEl) {
      container.append(listEl)
      listEl = null
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushList()
      continue
    }
    const stepMatch = line.match(/^\d+\.\s+(.*)$/)
    if (stepMatch) {
      if (!listEl || listEl.tagName !== 'OL') {
        flushList()
        listEl = el('ol', 'help-msg-list')
      }
      listEl.append(el('li', '', stepMatch[1]))
      continue
    }
    const bulletMatch = line.match(/^[-•]\s+(.*)$/)
    if (bulletMatch) {
      if (!listEl || listEl.tagName !== 'UL') {
        flushList()
        listEl = el('ul', 'help-msg-list')
      }
      listEl.append(el('li', '', bulletMatch[1]))
      continue
    }
    flushList()
    container.append(el('p', 'help-msg-p', line))
  }
  flushList()
}

export function mountHelpChat(options = {}) {
  if (document.getElementById('help-chat-root')) return null

  const fetchImpl = options.fetchImpl || window.fetch.bind(window)
  const workspace = options.workspace || document.getElementById('workspace')

  let isOpen = false
  let isSending = false
  let history = []

  const root = el('div', 'help-chat-root')
  root.id = 'help-chat-root'
  root.hidden = workspace ? workspace.hidden : false

  // Floating "?" button
  const fab = el('button', 'help-fab', '?')
  fab.id = 'help-chat-fab'
  fab.type = 'button'
  fab.setAttribute('aria-label', 'Open Club Desk Assistant')
  fab.setAttribute('aria-expanded', 'false')
  fab.setAttribute('aria-controls', 'help-chat-drawer')
  fab.title = 'Club Desk Assistant'

  // Compact chat drawer
  const drawer = el('section', 'help-drawer')
  drawer.id = 'help-chat-drawer'
  drawer.setAttribute('role', 'dialog')
  drawer.setAttribute('aria-modal', 'false')
  drawer.setAttribute('aria-labelledby', 'help-drawer-title')
  drawer.hidden = true

  // Header
  const header = el('header', 'help-drawer-head')
  const brand = el('div', 'help-drawer-brand')
  const iconBadge = el('span', 'help-drawer-icon')
  iconBadge.append(createSvgIcon([
    'M12 3a7 7 0 0 0-7 7c0 2.6 1.4 4.8 3.5 6l-.5 4 3.5-2h.5a7 7 0 0 0 0-14Z',
    'M9.8 9.2a2.2 2.2 0 0 1 4.3.7c0 1.5-2.1 1.9-2.1 3.3',
    'M12 16.4h.01'
  ], 18))
  const titles = el('div', 'help-drawer-titles')
  const titleEl = el('h2', '', 'Club Desk Assistant')
  titleEl.id = 'help-drawer-title'
  const subtitleEl = el('p', '', 'Your guide to using Club Desk')
  titles.append(titleEl, subtitleEl)
  brand.append(iconBadge, titles)

  const headActions = el('div', 'help-drawer-actions')
  const resetBtn = el('button', 'help-icon-btn')
  resetBtn.id = 'help-chat-reset'
  resetBtn.type = 'button'
  resetBtn.setAttribute('aria-label', 'Reset conversation')
  resetBtn.title = 'Reset conversation'
  resetBtn.append(createSvgIcon(['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5'], 16))

  const closeBtn = el('button', 'help-icon-btn', '×')
  closeBtn.id = 'help-chat-close'
  closeBtn.type = 'button'
  closeBtn.setAttribute('aria-label', 'Close Club Desk Assistant')
  closeBtn.title = 'Close'

  headActions.append(resetBtn, closeBtn)
  header.append(brand, headActions)

  // Scrollable messages area
  const messagesEl = el('div', 'help-messages')
  messagesEl.id = 'help-chat-messages'
  messagesEl.setAttribute('role', 'log')
  messagesEl.setAttribute('aria-live', 'polite')
  messagesEl.setAttribute('aria-relevant', 'additions')

  // Composer / input area
  const form = el('form', 'help-composer')
  form.id = 'help-chat-form'
  const input = el('textarea', 'help-input')
  input.id = 'help-chat-input'
  input.rows = 1
  input.maxLength = MAX_QUESTION_LENGTH
  input.placeholder = 'Ask me how to use Club Desk...'
  input.setAttribute('aria-label', 'Ask me how to use Club Desk')
  input.autocomplete = 'off'

  const sendBtn = el('button', 'help-send-btn primary', 'Send')
  sendBtn.id = 'help-chat-send'
  sendBtn.type = 'submit'
  sendBtn.setAttribute('aria-label', 'Send message')

  form.append(input, sendBtn)
  drawer.append(header, messagesEl, form)
  root.append(drawer, fab)
  document.body.append(root)

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight
  }

  function appendMessage(role, text, meta = {}) {
    const bubble = el('div', `help-msg help-msg-${role}${meta.isError ? ' is-error' : ''}`)
    const body = el('div', 'help-msg-body')
    if (role === 'assistant' && !meta.isError) {
      renderSafeMessageContent(body, text)
    } else {
      body.append(el('p', 'help-msg-p', text))
    }
    bubble.append(body)
    if (role === 'assistant' && !meta.isError && meta.mode) {
      const label = meta.mode === 'ai' ? 'AI guide' : 'Help guide · Offline'
      bubble.append(el('span', 'help-msg-meta', label))
    }
    messagesEl.append(bubble)
    scrollToBottom()
    return bubble
  }

  function appendLoading() {
    const bubble = el('div', 'help-msg help-msg-assistant help-msg-loading')
    bubble.setAttribute('aria-label', 'Assistant is typing')
    const dots = el('div', 'help-typing-dots')
    dots.append(el('span'), el('span'), el('span'))
    bubble.append(dots, el('span', 'help-loading-text', 'Checking the help guide...'))
    messagesEl.append(bubble)
    scrollToBottom()
    return bubble
  }

  function renderWelcome() {
    messagesEl.replaceChildren()
    appendMessage('assistant', WELCOME_TEXT)
    const starterWrap = el('div', 'help-starters')
    starterWrap.id = 'help-chat-starters'
    starterWrap.setAttribute('aria-label', 'Quick starter questions')
    for (const q of QUICK_PROMPTS) {
      const chip = el('button', 'help-starter-chip', q)
      chip.type = 'button'
      chip.addEventListener('click', () => {
        sendQuestion(q)
      })
      starterWrap.append(chip)
    }
    messagesEl.append(starterWrap)
    scrollToBottom()
  }

  function resetConversation() {
    if (isSending) return
    history = []
    input.value = ''
    input.style.height = 'auto'
    renderWelcome()
    if (isOpen) input.focus()
  }

  function setDrawerOpen(next) {
    isOpen = Boolean(next)
    drawer.hidden = !isOpen
    fab.setAttribute('aria-expanded', String(isOpen))
    fab.classList.toggle('is-open', isOpen)
    if (isOpen) {
      scrollToBottom()
      input.focus()
    } else {
      fab.focus()
    }
  }

  async function sendQuestion(rawText) {
    if (isSending) return
    const question = String(rawText ?? '').trim()
    if (!question) {
      input.focus()
      return
    }
    if (question.length > MAX_QUESTION_LENGTH) {
      appendMessage('assistant', `Please keep your question under ${MAX_QUESTION_LENGTH} characters.`, { isError: true })
      return
    }

    const starters = document.getElementById('help-chat-starters')
    if (starters) starters.remove()

    isSending = true
    sendBtn.disabled = true
    input.disabled = true
    resetBtn.disabled = true
    input.value = ''
    input.style.height = 'auto'

    appendMessage('user', question)
    const loadingEl = appendLoading()

    try {
      const response = await fetchImpl('/api/help-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          history: history.slice(-6)
        })
      })
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      loadingEl.remove()

      if (!response.ok || !data?.success) {
        const msg = data?.error || (response.status === 401
          ? 'Please sign in again to use the Club Desk Assistant.'
          : 'Sorry, something went wrong while fetching help. Please try again.')
        appendMessage('assistant', msg, { isError: true })
      } else {
        appendMessage('assistant', data.answer, { mode: data.mode || 'offline' })
        history.push(
          { role: 'user', content: question },
          { role: 'assistant', content: data.answer }
        )
        if (history.length > 12) history = history.slice(-12)
      }
    } catch {
      loadingEl.remove()
      appendMessage(
        'assistant',
        'Could not reach the Club Desk Assistant right now. Check your connection and try again.',
        { isError: true }
      )
    } finally {
      isSending = false
      sendBtn.disabled = false
      input.disabled = false
      resetBtn.disabled = false
      if (isOpen) input.focus()
    }
  }

  // Event listeners
  fab.addEventListener('click', () => setDrawerOpen(!isOpen))
  closeBtn.addEventListener('click', () => setDrawerOpen(false))
  resetBtn.addEventListener('click', resetConversation)
  form.addEventListener('submit', event => {
    event.preventDefault()
    sendQuestion(input.value)
  })
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendQuestion(input.value)
    }
  })
  input.addEventListener('input', () => {
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight, 108) + 'px'
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && isOpen) {
      setDrawerOpen(false)
    }
  })

  // Keep assistant visible strictly on authenticated workspace screens
  if (workspace && typeof MutationObserver === 'function') {
    const syncVisibility = () => {
      const visible = !workspace.hidden
      root.hidden = !visible
      if (!visible && isOpen) {
        isOpen = false
        drawer.hidden = true
        fab.setAttribute('aria-expanded', 'false')
        fab.classList.remove('is-open')
      }
    }
    const observer = new MutationObserver(syncVisibility)
    observer.observe(workspace, { attributes: true, attributeFilter: ['hidden'] })
    syncVisibility()
  }

  renderWelcome()
  return { root, fab, drawer, sendQuestion, resetConversation, setDrawerOpen }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => mountHelpChat())
  } else {
    mountHelpChat()
  }
}
