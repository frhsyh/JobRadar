/**
 * JobRadar Telegram Bot — MVP compatible with the latest JobRadar source.
 *
 * Commands:
 *   /start
 *   /link <email>
 *   /profile
 *   /matches
 *   /alerts [on|off|status]
 *   /unlink
 *   /help
 *
 * Development note: /link uses email only for the first prototype.
 * Replace it with a one-time website linking code before public deployment.
 */
require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const pool = require('../config/db');
const { runRBES, recommendJobs } = require('../rbes/engine');

const token = process.env.TELEGRAM_BOT_TOKEN;
const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');

if (!token) {
  console.error('[bot] TELEGRAM_BOT_TOKEN is missing from backend/.env');
  console.error('[bot] Create a bot with @BotFather, paste the token, then run: npm run bot');
  process.exit(1);
}

const bot = new Telegraf(token);

const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

const formatSalary = (min, max) => {
  if (!min && !max) return 'Not stated';
  if (min && max) return `RM ${Number(min).toLocaleString()} – RM ${Number(max).toLocaleString()}`;
  return `RM ${Number(min || max).toLocaleString()}`;
};

const getLinkedUser = async (chatId) => {
  const [rows] = await pool.query(
    `SELECT u.user_id, u.full_name, u.email,
            p.profile_id, p.preferred_work_type, p.preferred_location,
            p.expected_salary_min, p.expected_salary_max, p.profile_completion
     FROM users u
     JOIN user_profiles p ON p.user_id = u.user_id
     WHERE p.telegram_chat_id = ?`,
    [String(chatId)]
  );
  return rows[0] || null;
};

const commandText = [
  '<b>JobRadar Telegram Assistant</b>',
  '',
  '/link your@email.com — connect your account',
  '/profile — view your matching preferences',
  '/matches — view your top five job matches',
  '/alerts — enable or disable new-match notifications',
  '/unlink — disconnect this Telegram chat',
  '/help — show the command list',
].join('\n');

bot.start((ctx) => ctx.replyWithHTML(
  `Welcome to JobRadar, ${escapeHtml(ctx.from.first_name || 'job seeker')}! 🛰️\n\n${commandText}`
));

bot.help((ctx) => ctx.replyWithHTML(commandText));

bot.command('link', async (ctx) => {
  const text = ctx.message.text.trim();
  const email = text.split(/\s+/)[1]?.toLowerCase();

  if (!email) {
    return ctx.reply('Usage: /link your@email.com');
  }

  try {
    const [users] = await pool.query(
      `SELECT u.user_id, u.full_name, p.telegram_chat_id
       FROM users u
       JOIN user_profiles p ON p.user_id = u.user_id
       WHERE LOWER(u.email) = ?`,
      [email]
    );

    if (users.length === 0) {
      return ctx.reply('No JobRadar account was found with that email. Register on the website first.');
    }

    const user = users[0];
    const chatId = String(ctx.chat.id);

    // One Telegram chat can only be connected to one profile.
    await pool.query(
      'UPDATE user_profiles SET telegram_chat_id = NULL WHERE telegram_chat_id = ? AND user_id != ?',
      [chatId, user.user_id]
    );

    await pool.query(
      'UPDATE user_profiles SET telegram_chat_id = ? WHERE user_id = ?',
      [chatId, user.user_id]
    );

    return ctx.replyWithHTML(
      `✅ Connected to <b>${escapeHtml(user.full_name)}</b>.\n\nNotifications are off by default. Send /alerts to enable them.\nSend /profile to check your preferences or /matches to view recommendations.`
    );
  } catch (err) {
    console.error('[bot] link error:', err);
    return ctx.reply('I could not connect the account. Check that MySQL and the JobRadar database are running.');
  }
});

bot.command('profile', async (ctx) => {
  try {
    const user = await getLinkedUser(ctx.chat.id);
    if (!user) return ctx.reply('Connect your account first: /link your@email.com');

    const [skills] = await pool.query(
      `SELECT s.skill_name
       FROM user_skills us
       JOIN skills s ON s.skill_id = us.skill_id
       WHERE us.profile_id = ?
       ORDER BY s.skill_name`,
      [user.profile_id]
    );

    const skillText = skills.length
      ? skills.map((skill) => escapeHtml(skill.skill_name)).join(', ')
      : 'No skills selected yet';

    return ctx.replyWithHTML([
      '<b>Your JobRadar profile</b>',
      '',
      `<b>Name:</b> ${escapeHtml(user.full_name)}`,
      `<b>Email:</b> ${escapeHtml(user.email)}`,
      `<b>Preferred work type:</b> ${escapeHtml(user.preferred_work_type || 'Any')}`,
      `<b>Preferred location:</b> ${escapeHtml(user.preferred_location || 'Any')}`,
      `<b>Expected salary:</b> ${escapeHtml(formatSalary(user.expected_salary_min, user.expected_salary_max))}`,
      `<b>Skills:</b> ${skillText}`,
      '',
      'Update your preferences and skills on the JobRadar website before requesting matches.',
    ].join('\n'));
  } catch (err) {
    console.error('[bot] profile error:', err);
    return ctx.reply('I could not load your profile.');
  }
});

bot.command('matches', async (ctx) => {
  try {
    const user = await getLinkedUser(ctx.chat.id);
    if (!user) return ctx.reply('Connect your account first: /link your@email.com');

    const statusMessage = await ctx.reply('Calculating your latest matches…');
    const jobs = await recommendJobs(user.user_id, { limit: 5, candidateCap: 200 });

    if (jobs.length === 0) {
      await ctx.telegram.deleteMessage(ctx.chat.id, statusMessage.message_id).catch(() => {});
      return ctx.reply('No jobs are available to score yet. Run the scraper or seed the database first.');
    }

    await ctx.telegram.deleteMessage(ctx.chat.id, statusMessage.message_id).catch(() => {});
    await ctx.replyWithHTML(`<b>Top ${jobs.length} matches for ${escapeHtml(user.full_name)}</b>`);

    for (let index = 0; index < jobs.length; index += 1) {
      const job = jobs[index];
      const destination = job.source_url || `${frontendUrl}/jobs/${job.job_id}`;
      const text = [
        `<b>${index + 1}. ${escapeHtml(job.title)}</b>`,
        `<b>Company:</b> ${escapeHtml(job.company_name)}`,
        `<b>Match:</b> ${job.matchScore}%`,
        `<b>Location:</b> ${escapeHtml(job.location || 'Not stated')}`,
        `<b>Work type:</b> ${escapeHtml(job.work_type || 'Not stated')}`,
        `<b>Salary:</b> ${escapeHtml(formatSalary(job.salary_min, job.salary_max))}`,
        `<b>Source:</b> ${escapeHtml(job.source_name || job.source || 'JobRadar')}`,
      ].join('\n');

      const buttons = [
        Markup.button.callback('Why this match?', `why:${job.job_id}`),
        Markup.button.url('View job', destination),
      ];

      await ctx.replyWithHTML(text, Markup.inlineKeyboard([buttons]));
    }

    return undefined;
  } catch (err) {
    console.error('[bot] matches error:', err);
    return ctx.reply('I could not calculate matches. Ensure your profile has skills and the jobs have been tagged with skills.');
  }
});

bot.action(/^why:(\d+)$/, async (ctx) => {
  try {
    await ctx.answerCbQuery();
    const user = await getLinkedUser(ctx.chat.id);
    if (!user) return ctx.reply('Connect your account first: /link your@email.com');

    const jobId = Number(ctx.match[1]);
    const [[job], result] = await Promise.all([
      pool.query(
        'SELECT title, company_name FROM job_listings WHERE job_id = ?',
        [jobId]
      ).then(([rows]) => rows),
      runRBES(user.user_id, jobId),
    ]);

    if (!job) return ctx.reply('That job is no longer available.');

    const matched = result.matched.length
      ? result.matched.map((skill) => escapeHtml(skill.skill_name)).join(', ')
      : 'None';
    const missing = result.missing.length
      ? result.missing.map((skill) => escapeHtml(skill.skill_name)).join(', ')
      : 'None';
    const strengthen = result.strengthen.length
      ? result.strengthen.map((skill) => escapeHtml(skill.skill_name)).join(', ')
      : 'None';

    return ctx.replyWithHTML([
      `<b>${escapeHtml(job.title)}</b>`,
      `${escapeHtml(job.company_name)} — <b>${result.matchScore}% match</b>`,
      '',
      `<b>Skills:</b> ${result.skillScore}%`,
      `<b>Location:</b> ${result.locationScore}%`,
      `<b>Salary:</b> ${result.salaryScore}%`,
      `<b>Work type:</b> ${result.workTypeScore}%`,
      '',
      `<b>Matched skills:</b> ${matched}`,
      `<b>Missing mandatory skills:</b> ${missing}`,
      `<b>Estimated skills:</b> ${strengthen}`,
    ].join('\n'));
  } catch (err) {
    console.error('[bot] explanation error:', err);
    return ctx.reply('I could not load the matching explanation for this job.');
  }
});

// ============================================
// SAVE JOB FROM TELEGRAM
// Handles the "Save job" button in notifications
// ============================================
bot.action(/^save:(\d+)$/, async (ctx) => {
  try {
    const user = await getLinkedUser(ctx.chat.id);

    if (!user) {
      return ctx.answerCbQuery(
        'Connect your JobRadar account first.',
        { show_alert: true }
      );
    }

    const jobId = Number(ctx.match[1]);

    if (!Number.isInteger(jobId) || jobId <= 0) {
      return ctx.answerCbQuery(
        'Invalid job.',
        { show_alert: true }
      );
    }

    // Confirm that the job still exists
    const [jobs] = await pool.query(
      `SELECT job_id
       FROM job_listings
       WHERE job_id = ?
       LIMIT 1`,
      [jobId]
    );

    if (jobs.length === 0) {
      return ctx.answerCbQuery(
        'This job is no longer available.',
        { show_alert: true }
      );
    }

    // Save into the same table used by the website
    const [result] = await pool.query(
      `INSERT IGNORE INTO saved_jobs
        (user_id, job_id)
       VALUES (?, ?)`,
      [user.user_id, jobId]
    );

    if (result.affectedRows === 0) {
      return ctx.answerCbQuery('This job is already saved ⭐');
    }

    return ctx.answerCbQuery('Job saved successfully ⭐');
  } catch (err) {
    console.error('[bot] save job error:', err);

    return ctx.answerCbQuery(
      'Unable to save this job.',
      { show_alert: true }
    );
  }
});

const getAlertPreference = async (chatId) => {
  const [rows] = await pool.query(
    `SELECT p.telegram_notifications_enabled
     FROM user_profiles p
     WHERE p.telegram_chat_id = ?
     LIMIT 1`,
    [String(chatId)]
  );
  return rows[0] || null;
};

const alertKeyboard = (enabled) => Markup.inlineKeyboard([
  [
    Markup.button.callback(
      enabled ? '✅ Notifications enabled' : 'Enable notifications',
      'alerts:on'
    ),
    Markup.button.callback(
      enabled ? 'Disable notifications' : '🚫 Notifications disabled',
      'alerts:off'
    ),
  ],
]);

const sendAlertStatus = async (ctx) => {
  const preference = await getAlertPreference(ctx.chat.id);
  if (!preference) {
    return ctx.reply('Connect your account first: /link your@email.com');
  }

  const enabled = Boolean(preference.telegram_notifications_enabled);
  const status = enabled ? 'ON ✅' : 'OFF 🚫';
  return ctx.reply(
    `New-match notifications are ${status}.\n\n` +
    'When enabled, JobRadar sends newly scraped jobs that meet the configured matching percentage.',
    alertKeyboard(enabled)
  );
};

const updateAlertPreference = async (ctx, enabled, { editExistingMessage = false } = {}) => {
  const [result] = await pool.query(
    `UPDATE user_profiles
     SET telegram_notifications_enabled = ?
     WHERE telegram_chat_id = ?`,
    [enabled ? 1 : 0, String(ctx.chat.id)]
  );

  if (result.affectedRows === 0) {
    return ctx.reply('Connect your account first: /link your@email.com');
  }

  const confirmation = enabled
    ? '🔔 New-match notifications are now enabled.\n\nSend /alerts whenever you want to change this setting.'
    : '🔕 New-match notifications are now disabled.\n\nSend /alerts whenever you want to change this setting.';

  // A button selection edits the existing menu. Because no inline keyboard is
  // supplied here, Telegram removes the buttons after the decision is made.
  if (editExistingMessage) {
    return ctx.editMessageText(confirmation);
  }

  // Typed commands such as /alerts on and /alerts off receive a plain reply.
  return ctx.reply(confirmation);
};

bot.command('alerts', async (ctx) => {
  try {
    const option = ctx.message.text.trim().split(/\s+/)[1]?.toLowerCase();
    if (!option || option === 'status') return sendAlertStatus(ctx);
    if (option === 'on') return updateAlertPreference(ctx, true);
    if (option === 'off') return updateAlertPreference(ctx, false);
    return ctx.reply('Usage: /alerts, /alerts on, /alerts off, or /alerts status');
  } catch (err) {
    console.error('[bot] alerts error:', err);
    return ctx.reply('I could not update your notification preference. Ensure the database migration has been applied.');
  }
});

bot.action('alerts:on', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    return updateAlertPreference(ctx, true, { editExistingMessage: true });
  } catch (err) {
    console.error('[bot] alerts:on error:', err);
    return ctx.reply('I could not enable notifications.');
  }
});

bot.action('alerts:off', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    return updateAlertPreference(ctx, false, { editExistingMessage: true });
  } catch (err) {
    console.error('[bot] alerts:off error:', err);
    return ctx.reply('I could not disable notifications.');
  }
});

bot.command('unlink', async (ctx) => {
  try {
    const [result] = await pool.query(
      'UPDATE user_profiles SET telegram_chat_id = NULL, telegram_notifications_enabled = 0 WHERE telegram_chat_id = ?',
      [String(ctx.chat.id)]
    );

    if (result.affectedRows === 0) return ctx.reply('This Telegram chat is not connected to a JobRadar account.');
    return ctx.reply('Your Telegram chat has been disconnected from JobRadar.');
  } catch (err) {
    console.error('[bot] unlink error:', err);
    return ctx.reply('I could not disconnect the account.');
  }
});

bot.catch((err) => console.error('[bot] unhandled error:', err));

bot.telegram.setMyCommands([
  { command: 'start', description: 'Start JobRadar bot' },
  { command: 'link', description: 'Connect your JobRadar account' },
  { command: 'profile', description: 'View your matching profile' },
  { command: 'matches', description: 'View your top job matches' },
  { command: 'alerts', description: 'Manage new-match notifications' },
  { command: 'unlink', description: 'Disconnect this Telegram chat' },
  { command: 'help', description: 'Show available commands' },
]).catch((err) => console.warn('[bot] command menu warning:', err.message));

bot.launch().then(() => console.log('[bot] JobRadar Telegram bot is running.'));
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
