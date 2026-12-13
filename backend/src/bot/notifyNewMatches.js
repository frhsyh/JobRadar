/**
 * JobRadar Telegram notification worker.
 *
 * Purpose:
 *   Watches for jobs inserted AFTER this worker starts. Once a new job has
 *   been tagged in job_skills, it runs the existing RBES for every linked
 *   Telegram user and sends jobs that meet the configured match threshold.
 *
 * Run:
 *   node src/bot/notifyNewMatches.js
 *
 * Optional backend/.env values:
 *   TELEGRAM_MIN_MATCH=70
 *   NOTIFICATION_INTERVAL_MS=30000
 *   FRONTEND_URL=http://localhost:5173
 */
require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const pool = require('../config/db');
const { runRBES } = require('../rbes/engine');

const token = process.env.TELEGRAM_BOT_TOKEN;
const minMatch = Number.parseInt(process.env.TELEGRAM_MIN_MATCH || '70', 10);
const intervalMs = Number.parseInt(process.env.NOTIFICATION_INTERVAL_MS || '30000', 10);
const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');

if (!token) {
  console.error('[notify] TELEGRAM_BOT_TOKEN is missing from backend/.env');
  process.exit(1);
}

if (!Number.isInteger(minMatch) || minMatch < 0 || minMatch > 100) {
  console.error('[notify] TELEGRAM_MIN_MATCH must be an integer from 0 to 100.');
  process.exit(1);
}

if (!Number.isInteger(intervalMs) || intervalMs < 5000) {
  console.error('[notify] NOTIFICATION_INTERVAL_MS must be at least 5000.');
  process.exit(1);
}

const telegram = new Telegraf(token).telegram;
const workerStartedAt = new Date();
let checking = false;

const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

const formatSalary = (min, max) => {
  if (!min && !max) return 'Not stated';
  if (min && max) return `RM ${Number(min).toLocaleString()} – RM ${Number(max).toLocaleString()}`;
  return `RM ${Number(min || max).toLocaleString()}`;
};

async function getLinkedUsers() {
  const [users] = await pool.query(
    `SELECT u.user_id, u.full_name, p.telegram_chat_id
     FROM users u
     JOIN user_profiles p ON p.user_id = u.user_id
     WHERE p.telegram_chat_id IS NOT NULL
       AND p.telegram_chat_id <> ''
       AND p.telegram_notifications_enabled = 1`
  );
  return users;
}

async function getReadyNewJobs() {
  const [jobs] = await pool.query(
    `SELECT j.*
     FROM job_listings j
     WHERE j.created_at >= ?
       AND EXISTS (
         SELECT 1 FROM job_skills js WHERE js.job_id = j.job_id
       )
     ORDER BY j.job_id ASC`,
    [workerStartedAt]
  );
  return jobs;
}

async function wasProcessed(userId, jobId) {
  const [rows] = await pool.query(
    `SELECT notification_id
     FROM telegram_job_notifications
     WHERE user_id = ? AND job_id = ?
     LIMIT 1`,
    [userId, jobId]
  );
  return rows.length > 0;
}

async function markProcessed(user, job, matchScore, status) {
  await pool.query(
    `INSERT IGNORE INTO telegram_job_notifications
      (user_id, job_id, telegram_chat_id, match_score, notification_status)
     VALUES (?, ?, ?, ?, ?)`,
    [user.user_id, job.job_id, String(user.telegram_chat_id), matchScore, status]
  );
}

async function sendMatchNotification(user, job, result) {
  const destination = job.source_url || `${frontendUrl}/jobs/${job.job_id}`;
  const matchedSkills = result.matched.length
    ? result.matched.slice(0, 5).map((skill) => escapeHtml(skill.skill_name)).join(', ')
    : 'No directly matched skills';

  const message = [
    '🔔 <b>New JobRadar match</b>',
    '',
    `<b>${escapeHtml(job.title)}</b>`,
    `<b>Company:</b> ${escapeHtml(job.company_name)}`,
    `<b>Your match:</b> ${result.matchScore}%`,
    `<b>Location:</b> ${escapeHtml(job.location || 'Not stated')}`,
    `<b>Work type:</b> ${escapeHtml(job.work_type || 'Not stated')}`,
    `<b>Salary:</b> ${escapeHtml(formatSalary(job.salary_min, job.salary_max))}`,
    `<b>Source:</b> ${escapeHtml(job.source_name || job.source || 'JobRadar')}`,
    '',
    `<b>Matched skills:</b> ${matchedSkills}`,
  ].join('\n');

  await telegram.sendMessage(
    String(user.telegram_chat_id),
    message,
    {
      parse_mode: 'HTML',
      reply_markup: Markup.inlineKeyboard([
  [
    Markup.button.url('View job', destination),
    Markup.button.callback('⭐ Save job', `save:${job.job_id}`),
  ],
]).reply_markup,
    }
  );
}

async function checkForNewMatches() {
  if (checking) return;
  checking = true;

  try {
    const [users, jobs] = await Promise.all([getLinkedUsers(), getReadyNewJobs()]);

    if (users.length === 0 || jobs.length === 0) return;

    for (const job of jobs) {
      for (const user of users) {
        if (await wasProcessed(user.user_id, job.job_id)) continue;

        try {
          const result = await runRBES(user.user_id, job.job_id);

          if (result.matchScore >= minMatch) {
            await sendMatchNotification(user, job, result);
            await markProcessed(user, job, result.matchScore, 'sent');
            console.log(
              `[notify] Sent job ${job.job_id} to user ${user.user_id} (${result.matchScore}%).`
            );
          } else {
            await markProcessed(user, job, result.matchScore, 'below_threshold');
            console.log(
              `[notify] Skipped job ${job.job_id} for user ${user.user_id} (${result.matchScore}% < ${minMatch}%).`
            );
          }
        } catch (err) {
          // No database record is added on failure, so the worker can retry later.
          console.error(
            `[notify] Failed for user ${user.user_id}, job ${job.job_id}:`,
            err.message
          );
        }
      }
    }
  } catch (err) {
    console.error('[notify] Check failed:', err.message);
  } finally {
    checking = false;
  }
}

async function start() {
  // Verify that the token and database are reachable before starting the loop.
  const botInfo = await telegram.getMe();
  await pool.query('SELECT 1');

  console.log(`[notify] Logged in as @${botInfo.username}.`);
  console.log(`[notify] Watching jobs created after ${workerStartedAt.toLocaleString()}.`);
  console.log(`[notify] Match threshold: ${minMatch}%. Check interval: ${intervalMs} ms.`);
  console.log('[notify] Start this worker BEFORE running the scraper.');

  await checkForNewMatches();
  setInterval(checkForNewMatches, intervalMs);
}

async function shutdown(signal) {
  console.log(`\n[notify] Stopping (${signal})...`);
  await pool.end().catch(() => {});
  process.exit(0);
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

start().catch(async (err) => {
  console.error('[notify] Could not start:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
