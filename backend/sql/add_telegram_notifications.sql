-- ============================================================
-- Migration: Telegram new-match notifications
-- ============================================================
-- Adds the schema used by:
--   * src/bot/bot.js              (/alerts, /unlink)
--   * src/bot/notifyNewMatches.js (notification worker)
--
-- For databases created from an older schema.sql. Fresh installs
-- already get these objects from schema.sql.
--
-- Safe to run more than once: the column is added only if it does
-- not exist, and the table uses CREATE TABLE IF NOT EXISTS.
-- Purely additive: no existing rows are changed or deleted.
-- Requires MySQL 8.0+ (tested on 8.4).
--
-- Run (from backend/):
--   mysql -u root -p jobradar < sql/add_telegram_notifications.sql
-- ============================================================

-- 1) user_profiles.telegram_notifications_enabled
--    MySQL has no "ADD COLUMN IF NOT EXISTS", so check information_schema
--    and build the statement conditionally.
SET @jr_add_col := (
  SELECT IF(COUNT(*) = 0,
    'ALTER TABLE user_profiles ADD COLUMN telegram_notifications_enabled TINYINT(1) NOT NULL DEFAULT 0',
    'DO 0')
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'user_profiles'
    AND column_name = 'telegram_notifications_enabled'
);
PREPARE jr_stmt FROM @jr_add_col;
EXECUTE jr_stmt;
DEALLOCATE PREPARE jr_stmt;

-- 2) telegram_job_notifications: one row per (user, job) the worker has
--    evaluated, so the same job is never sent twice.
CREATE TABLE IF NOT EXISTS telegram_job_notifications (
  notification_id     INT AUTO_INCREMENT PRIMARY KEY,
  user_id             INT NOT NULL,
  job_id              INT NOT NULL,
  telegram_chat_id    VARCHAR(50) NOT NULL,
  match_score         INT NOT NULL,
  notification_status ENUM('sent', 'below_threshold') NOT NULL,
  created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_telegram_user_job (user_id, job_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id)       ON DELETE CASCADE,
  FOREIGN KEY (job_id)  REFERENCES job_listings(job_id) ON DELETE CASCADE
);
