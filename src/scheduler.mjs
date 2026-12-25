import './env.mjs'
import { recoverInterruptedCampaigns, processDueScheduledEmails } from './emails.mjs'
import {
  processTransactionalQueue,
  recoverInterruptedTransactionalEmails,
  syncAllEventReminders
} from './notifications.mjs'

const once = process.argv.includes('--once')
const rawInterval = Number(process.env.EMAIL_POLL_INTERVAL_MS || 30000)
const intervalMs = Number.isFinite(rawInterval) && rawInterval >= 5000 ? rawInterval : 30000

async function runCycle() {
  const synced = syncAllEventReminders()
  const campaigns = await processDueScheduledEmails()
  const tx = await processTransactionalQueue()
  if (synced || campaigns || tx) {
    console.log(`[ClubDesk Scheduler] syncedReminders=${synced} campaigns=${campaigns} transactional=${tx}`)
  }
}

async function main() {
  const recCamp = recoverInterruptedCampaigns()
  const recTx = recoverInterruptedTransactionalEmails()
  if (recCamp || recTx) {
    console.log(`[ClubDesk Scheduler] recovered campaigns=${recCamp} transactional=${recTx}`)
  }

  await runCycle()
  if (once) {
    process.exit(0)
  }

  console.log(`[ClubDesk Scheduler] Running continuously (poll interval: ${intervalMs}ms)`)
  const timer = setInterval(() => {
    runCycle().catch(err => console.error('[ClubDesk Scheduler] Cycle error:', err?.message || err))
  }, intervalMs)

  const shutdown = () => {
    clearInterval(timer)
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch(err => {
  console.error('[ClubDesk Scheduler] Fatal error:', err)
  process.exit(1)
})
