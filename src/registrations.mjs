import { randomUUID } from 'node:crypto'
import { db, transaction } from './store.mjs'
import { manages, PlannerError } from './planner.mjs'
import { isValidEmail, normalizeEmail, sanitizeHeader } from './mailer.mjs'
import {
  cancelPendingEventReminders,
  notifyEventRegistrationConfirmed,
  syncEventReminders
} from './notifications.mjs'

const eventById = db.prepare('SELECT * FROM events WHERE id = ?')

function requireOrganizer(actor) {
  if (!manages(actor)) throw new PlannerError(403, 'Only a Secretary or Event lead can view or manage event registrations.')
}

export function listPublicEvents() {
  return db.prepare(`
    SELECT e.id, e.title, e.goal, e.day, e.status, e.capacity, e.start_time, e.location,
           (SELECT count(*) FROM event_registrations r WHERE r.event_id = e.id AND r.status = 'registered') AS registered_count
    FROM events e
    WHERE e.status = 'scheduled'
    ORDER BY e.day ASC, e.title ASC
  `).all().map(ev => ({
    ...ev,
    spotsRemaining: ev.capacity !== null && ev.capacity !== undefined
      ? Math.max(0, Number(ev.capacity) - Number(ev.registered_count || 0))
      : null,
    isFull: ev.capacity !== null && ev.capacity !== undefined
      ? Number(ev.registered_count || 0) >= Number(ev.capacity)
      : false
  }))
}

export function registerForEvent(eventId, body = {}, actor = null) {
  const event = eventById.get(eventId)
  if (!event) throw new PlannerError(404, 'Event not found.')
  if (event.status === 'cancelled') throw new PlannerError(409, 'This event has been cancelled and is closed for registration.')
  if (event.status === 'completed') throw new PlannerError(409, 'This event has already been completed.')

  const rawName = body.name ?? actor?.name ?? ''
  const rawEmail = body.email ?? actor?.email ?? ''
  const cleanName = sanitizeHeader(rawName, 80)
  const cleanEmail = normalizeEmail(rawEmail)

  if (!cleanName || cleanName.length > 80) {
    throw new PlannerError(400, 'Full name must be 1–80 characters.')
  }
  if (!isValidEmail(cleanEmail)) {
    throw new PlannerError(400, 'Enter a valid email address.')
  }

  // Only link person_id when the authenticated actor matches this email (avoid impersonation).
  const matchedPersonId = actor && normalizeEmail(actor.email) === cleanEmail
    ? actor.id
    : null

  const now = new Date().toISOString()
  const result = transaction(() => {
    const existing = db.prepare('SELECT * FROM event_registrations WHERE event_id = ? AND email = ?').get(eventId, cleanEmail)
    if (existing && existing.status === 'registered') {
      throw new PlannerError(409, 'This email is already registered for ' + event.title + '.')
    }

    if (event.capacity !== null && event.capacity !== undefined) {
      const currentCount = db.prepare(
        "SELECT count(*) AS c FROM event_registrations WHERE event_id = ? AND status = 'registered'"
      ).get(eventId).c
      if (Number(currentCount) >= Number(event.capacity)) {
        throw new PlannerError(409, 'This event has reached full capacity (' + event.capacity + ' participants).')
      }
    }

    if (existing) {
      db.prepare(`
        UPDATE event_registrations
        SET name = ?, person_id = COALESCE(?, person_id), status = 'registered',
            registered_at = ?, cancelled_at = NULL, updated_at = ?
        WHERE id = ?
      `).run(cleanName, matchedPersonId, now, now, existing.id)
      return db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(existing.id)
    }

    const id = 'reg-' + randomUUID().slice(0, 10)
    db.prepare(`
      INSERT INTO event_registrations (id, event_id, person_id, name, email, status, registered_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'registered', ?, ?)
    `).run(id, eventId, matchedPersonId, cleanName, cleanEmail, now, now)
    return db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(id)
  })

  // Send confirmation email and schedule future 3d/1d/2h reminders safely.
  notifyEventRegistrationConfirmed({ registration: result, event })
  syncEventReminders(eventId)

  const registeredCount = db.prepare(
    "SELECT count(*) AS c FROM event_registrations WHERE event_id = ? AND status = 'registered'"
  ).get(eventId).c

  // Never return other participants' emails.
  return {
    registration: {
      id: result.id,
      event_id: result.event_id,
      name: result.name,
      email: result.email,
      status: result.status,
      registered_at: result.registered_at
    },
    event: {
      id: event.id,
      title: event.title,
      day: event.day,
      start_time: event.start_time,
      location: event.location,
      capacity: event.capacity,
      registered_count: registeredCount
    }
  }
}

export function listEventRegistrations(eventId, actor) {
  requireOrganizer(actor)
  const event = eventById.get(eventId)
  if (!event) throw new PlannerError(404, 'Event not found.')
  const registrations = db.prepare(`
    SELECT id, event_id, person_id, name, email, status, registered_at, cancelled_at, updated_at
    FROM event_registrations
    WHERE event_id = ?
    ORDER BY CASE status WHEN 'registered' THEN 0 WHEN 'waitlisted' THEN 1 ELSE 2 END, registered_at DESC
  `).all(eventId)
  const activeCount = registrations.filter(r => r.status === 'registered').length
  const cancelledCount = registrations.filter(r => r.status === 'cancelled').length
  return {
    event,
    registrations,
    stats: {
      total: registrations.length,
      registered: activeCount,
      cancelled: cancelledCount,
      capacity: event.capacity,
      spotsRemaining: event.capacity !== null && event.capacity !== undefined
        ? Math.max(0, Number(event.capacity) - activeCount)
        : null
    }
  }
}

export function listMyEventRegistrations(actor) {
  const email = normalizeEmail(actor.email)
  return db.prepare(`
    SELECT r.id, r.event_id, r.name, r.email, r.status, r.registered_at, r.cancelled_at,
           e.title AS event_title, e.day AS event_day, e.start_time, e.location, e.status AS event_status
    FROM event_registrations r
    JOIN events e ON e.id = r.event_id
    WHERE r.person_id = ? OR r.email = ?
    ORDER BY e.day ASC, r.registered_at DESC
  `).all(actor.id, email)
}

export function cancelEventRegistration(eventId, registrationId, actor) {
  const reg = db.prepare('SELECT * FROM event_registrations WHERE id = ? AND event_id = ?').get(registrationId, eventId)
  if (!reg) throw new PlannerError(404, 'Registration not found.')

  const isOwner = reg.person_id === actor.id || normalizeEmail(reg.email) === normalizeEmail(actor.email)
  if (!manages(actor) && !isOwner) {
    throw new PlannerError(403, 'You can only cancel your own registration.')
  }
  if (reg.status === 'cancelled') {
    return { registration: reg, alreadyCancelled: true }
  }

  const now = new Date().toISOString()
  transaction(() => {
    db.prepare("UPDATE event_registrations SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?")
      .run(now, now, registrationId)
    cancelPendingEventReminders(eventId, reg.email)
  })

  return {
    registration: db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(registrationId),
    cancelled: true
  }
}
