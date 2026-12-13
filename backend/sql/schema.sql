-- ============================================================
-- JobRadar — Full Database Schema (MySQL)
-- Run once:  mysql -u root -p < sql/schema.sql
-- ============================================================
CREATE DATABASE IF NOT EXISTS jobradar;
USE jobradar;

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  user_id       INT AUTO_INCREMENT PRIMARY KEY,
  full_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('job_seeker', 'employer', 'admin') NOT NULL DEFAULT 'job_seeker',
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ============================================================
-- USER_PROFILES  (job preferences — used by the recommender)
-- ============================================================
CREATE TABLE IF NOT EXISTS user_profiles (
  profile_id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id             INT NOT NULL,
  preferred_work_type ENUM('Remote', 'Hybrid', 'On-site') DEFAULT 'Remote',
  preferred_location  VARCHAR(100),
  expected_salary_min INT,
  expected_salary_max INT,
  telegram_chat_id    VARCHAR(50),          -- links a user to their Telegram bot chat
  telegram_notifications_enabled TINYINT(1) NOT NULL DEFAULT 0, -- toggled by /alerts
  profile_completion  INT DEFAULT 0,
  created_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- ============================================================
-- SKILLS  (master list, grouped by category)
-- ============================================================
CREATE TABLE IF NOT EXISTS skills (
  skill_id   INT AUTO_INCREMENT PRIMARY KEY,
  skill_name VARCHAR(100) NOT NULL,
  category   VARCHAR(80)  NOT NULL,
  UNIQUE KEY uq_skill (skill_name)
);

-- ============================================================
-- USER_SKILLS  (which skills a user has — junction table)
-- ============================================================
CREATE TABLE IF NOT EXISTS user_skills (
  profile_id INT NOT NULL,
  skill_id   INT NOT NULL,
  PRIMARY KEY (profile_id, skill_id),
  FOREIGN KEY (profile_id) REFERENCES user_profiles(profile_id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id)   REFERENCES skills(skill_id)          ON DELETE CASCADE
);

-- Optional employment types a user is interested in. No rows means open to all.
CREATE TABLE IF NOT EXISTS user_employment_preferences (
  profile_id       INT NOT NULL,
  employment_type ENUM('Full-time', 'Part-time', 'Contract', 'Internship') NOT NULL,
  PRIMARY KEY (profile_id, employment_type),
  FOREIGN KEY (profile_id) REFERENCES user_profiles(profile_id) ON DELETE CASCADE
);

-- ============================================================
-- JOB_LISTINGS
-- All listings are aggregated from external job sites and opened at the source.
-- ============================================================
CREATE TABLE IF NOT EXISTS job_listings (
  job_id          INT AUTO_INCREMENT PRIMARY KEY,
  source          ENUM('scraped') NOT NULL DEFAULT 'scraped',
  source_name     VARCHAR(50),          -- e.g. 'MauKerja', 'Hiredly', 'MYFutureJobs'
  source_url      VARCHAR(500),
  canonical_source_url VARCHAR(500),    -- source URL without tracking parameters
  employer_id     INT NULL,
  title           VARCHAR(150) NOT NULL,
  company_name    VARCHAR(150) NOT NULL,
  description     TEXT,
  work_type       ENUM('Remote', 'Hybrid', 'On-site') DEFAULT 'On-site',
  employment_type ENUM('Full-time', 'Part-time', 'Contract', 'Internship') DEFAULT 'Full-time',
  location        VARCHAR(100),
  category        VARCHAR(80),          -- one of the 5 industries (set by tagJobSkills.js)
  salary_min      INT,
  salary_max      INT,
  is_verified     BOOLEAN DEFAULT FALSE, -- retained for compatibility; external listings are false
  scraped_at      TIMESTAMP NULL,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_job_source_identity (source_name, canonical_source_url),
  FOREIGN KEY (employer_id) REFERENCES users(user_id) ON DELETE SET NULL
);

-- ============================================================
-- JOB_SKILLS  (skills a job requires — junction table)
-- ============================================================
CREATE TABLE IF NOT EXISTS job_skills (
  job_id       INT NOT NULL,
  skill_id     INT NOT NULL,
  is_mandatory BOOLEAN DEFAULT TRUE,
  PRIMARY KEY (job_id, skill_id),
  FOREIGN KEY (job_id)   REFERENCES job_listings(job_id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id) REFERENCES skills(skill_id)     ON DELETE CASCADE
);

-- Raw skill labels exactly as shown on an external job page. These are kept
-- for transparency even when JobRadar cannot map them to its skill catalogue.
CREATE TABLE IF NOT EXISTS raw_job_skills (
  raw_skill_id INT AUTO_INCREMENT PRIMARY KEY,
  job_id       INT NOT NULL,
  skill_name   VARCHAR(120) NOT NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_job_raw_skill (job_id, skill_name),
  FOREIGN KEY (job_id) REFERENCES job_listings(job_id) ON DELETE CASCADE
);

-- A raw source label may map to more than one canonical catalogue skill.
CREATE TABLE IF NOT EXISTS raw_job_skill_mappings (
  raw_skill_id INT NOT NULL,
  skill_id     INT NOT NULL,
  PRIMARY KEY (raw_skill_id, skill_id),
  FOREIGN KEY (raw_skill_id) REFERENCES raw_job_skills(raw_skill_id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id)     REFERENCES skills(skill_id)             ON DELETE CASCADE
);

-- ============================================================
-- COURSE_RECOMMENDATIONS  (suggested courses to close skill gaps)
-- ============================================================
CREATE TABLE IF NOT EXISTS course_recommendations (
  rec_id   INT AUTO_INCREMENT PRIMARY KEY,
  skill_id INT NOT NULL,
  title    VARCHAR(200) NOT NULL,
  platform VARCHAR(120),
  link     VARCHAR(500),
  FOREIGN KEY (skill_id) REFERENCES skills(skill_id) ON DELETE CASCADE
);

-- ============================================================
-- SAVED_JOBS  (bookmarks across all platforms + self-marked applied)
-- ============================================================
CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id  INT NOT NULL,
  job_id   INT NOT NULL,
  applied  BOOLEAN DEFAULT FALSE,
  applied_at TIMESTAMP NULL,
  saved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, job_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id)       ON DELETE CASCADE,
  FOREIGN KEY (job_id)  REFERENCES job_listings(job_id) ON DELETE CASCADE
);

-- ============================================================
-- TELEGRAM_JOB_NOTIFICATIONS  (one row per user/job evaluated by
-- src/bot/notifyNewMatches.js, so a job is never sent twice)
-- ============================================================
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

-- ============================================================
-- SEED: skill catalogue — 5 industries, 65 skills
-- (Profile page + recommender read from this table)
-- ============================================================
INSERT IGNORE INTO skills (skill_name, category) VALUES
  -- IT & Technology
  ('HTML & CSS', 'IT & Technology'),
  ('JavaScript', 'IT & Technology'),
  ('React.js', 'IT & Technology'),
  ('Node.js', 'IT & Technology'),
  ('Python', 'IT & Technology'),
  ('Java', 'IT & Technology'),
  ('SQL', 'IT & Technology'),
  ('PHP', 'IT & Technology'),
  ('Git & Version Control', 'IT & Technology'),
  ('REST APIs', 'IT & Technology'),
  ('Data Analysis', 'IT & Technology'),
  ('Cloud Computing', 'IT & Technology'),
  ('Cybersecurity', 'IT & Technology'),
  ('Mobile App Development', 'IT & Technology'),

  -- Sales & Marketing
  ('Digital Marketing', 'Sales & Marketing'),
  ('SEO', 'Sales & Marketing'),
  ('Social Media Marketing', 'Sales & Marketing'),
  ('Content Marketing', 'Sales & Marketing'),
  ('Google Ads', 'Sales & Marketing'),
  ('Email Marketing', 'Sales & Marketing'),
  ('Copywriting', 'Sales & Marketing'),
  ('Market Research', 'Sales & Marketing'),
  ('Lead Generation', 'Sales & Marketing'),
  ('CRM Software', 'Sales & Marketing'),
  ('Sales Negotiation', 'Sales & Marketing'),
  ('Brand Management', 'Sales & Marketing'),
  ('Business Development', 'Sales & Marketing'),

  -- Administration & Clerical
  ('Microsoft Word', 'Administration & Clerical'),
  ('Microsoft Excel', 'Administration & Clerical'),
  ('Microsoft PowerPoint', 'Administration & Clerical'),
  ('Data Entry', 'Administration & Clerical'),
  ('Records Management', 'Administration & Clerical'),
  ('Calendar Management', 'Administration & Clerical'),
  ('Minute Taking', 'Administration & Clerical'),
  ('Office Administration', 'Administration & Clerical'),
  ('Typing', 'Administration & Clerical'),
  ('Document Preparation', 'Administration & Clerical'),
  ('Scheduling', 'Administration & Clerical'),
  ('Inventory Management', 'Administration & Clerical'),

  -- Customer Service
  ('Communication', 'Customer Service'),
  ('Live Chat Support', 'Customer Service'),
  ('Call Handling', 'Customer Service'),
  ('Complaint Resolution', 'Customer Service'),
  ('Active Listening', 'Customer Service'),
  ('Product Knowledge', 'Customer Service'),
  ('Ticketing Systems', 'Customer Service'),
  ('Multitasking', 'Customer Service'),
  ('Conflict Resolution', 'Customer Service'),
  ('Help Desk Support', 'Customer Service'),

  -- Finance & Accounting
  ('Bookkeeping', 'Finance & Accounting'),
  ('Accounts Payable', 'Finance & Accounting'),
  ('Accounts Receivable', 'Finance & Accounting'),
  ('Financial Reporting', 'Finance & Accounting'),
  ('Taxation', 'Finance & Accounting'),
  ('Auditing', 'Finance & Accounting'),
  ('Payroll Processing', 'Finance & Accounting'),
  ('Budgeting & Forecasting', 'Finance & Accounting'),
  ('Financial Analysis', 'Finance & Accounting'),
  ('Cost Accounting', 'Finance & Accounting'),
  ('AutoCount Software', 'Finance & Accounting'),
  ('MYOB Accounting', 'Finance & Accounting'),
  ('Bank Reconciliation', 'Finance & Accounting');

INSERT IGNORE INTO skills (skill_name, category) VALUES
  ('English Proficiency', 'Languages'),
  ('Bahasa Malaysia Proficiency', 'Languages'),
  ('Mandarin Proficiency', 'Languages'),
  ('Cantonese Proficiency', 'Languages'),
  ('Tamil Proficiency', 'Languages');

INSERT IGNORE INTO skills (skill_name, category) VALUES
  ('Power BI', 'IT & Technology'), ('Tableau', 'IT & Technology'),
  ('Business Intelligence', 'IT & Technology'), ('Agile Methodologies', 'IT & Technology'),
  ('Data Visualization', 'IT & Technology'), ('MySQL', 'IT & Technology'),
  ('C# / .NET', 'IT & Technology'),
  ('Microsoft Office', 'Administration & Clerical'), ('Record Keeping', 'Administration & Clerical'),
  ('Office Management', 'Administration & Clerical'),
  ('Call Center Operations', 'Customer Service'),
  ('E-invoice', 'Finance & Accounting'), ('General Ledger', 'Finance & Accounting'),
  ('Cash Flow Management', 'Finance & Accounting'), ('Tax Compliance', 'Finance & Accounting'),
  ('QuickBooks', 'Finance & Accounting'), ('UBS Accounting', 'Finance & Accounting'),
  ('Content Creation', 'Sales & Marketing'), ('Google Analytics', 'Sales & Marketing'),
  ('PPC Advertising', 'Sales & Marketing'), ('Canva', 'Sales & Marketing'),
  ('Video Editing', 'Sales & Marketing');
