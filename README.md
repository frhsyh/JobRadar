# JobRadar — Job Aggregation & Rule-Based Matching Platform

JobRadar collects job listings from several Malaysian job websites into one database. It tags each listing with the skills it requires, and ranks every job by how well it fits a user's profile, using a transparent **Rule-Based Expert System (RBES)**. Users see their matches in a **React web app** or through a **Telegram bot**, which can also send alerts when new high-scoring jobs appear.

> Built as an academic project to practise full-stack development: web scraping, relational database design, a REST API, a single-page frontend and a chat-bot integration.

---

## Table of Contents

1. [Project Objectives](#project-objectives)
2. [Key Features](#key-features)
3. [Technologies and Tools](#technologies-and-tools)
4. [System Architecture and Workflow](#system-architecture-and-workflow)
5. [Project Folder Structure](#project-folder-structure)
6. [Database Overview](#database-overview)
7. [Installation and Setup](#installation-and-setup)
8. [Environment Variables](#environment-variables)
9. [Running the Application](#running-the-application)
10. [Telegram Bot Setup](#telegram-bot-setup)
11. [Screenshots / Demo](#screenshots--demo)
12. [Project Status and Known Limitations](#project-status-and-known-limitations)
13. [Future Improvements](#future-improvements)
14. [Author](#author)

---

## Project Objectives

- **Reduce job-search effort**: one place to browse listings from multiple job portals instead of checking each site separately.
- **Explain the matching**: show users *why* a job fits them (skill, location, salary and work-type scores) instead of an opaque ranking.
- **Show skill gaps**: show which required skills a user is missing for a given job.
- **Reach users where they are**: deliver matches and new-job alerts through Telegram.

---

## Key Features

Everything listed here is implemented in the source code.

### 1. Multi-source web scraping (`backend/src/scrapers/`)
- Puppeteer scraper with the stealth plugin, with a site profile for each of **MauKerja, Hiredly, MYFutureJobs and JobStreet**.
- **Batch mode** (`runBatch.js`): runs a set of keywords for 5 industries against every site, with a delay you can set between requests.
- **Second-pass detail scrapers** visit each job's page to collect more reliable data:
  - `scrapeMaukerjaSkills.js`: skills from MauKerja's *Kemahiran* section
  - `scrapeHiredlySkills.js`: skill chips from Hiredly, with an `--audit` mode that lists unmatched labels
  - `scrapeMaukerjaDetails.js`: salary and location from MauKerja detail pages
- **De-duplication**: tracking parameters (`utm_*`, `ref`, `fbclid`…) are stripped from URLs, and a unique key on `(source_name, canonical_source_url)` stops the same job being stored twice.
- **Selector inspector** (`inspect.js`): saves the rendered HTML and a screenshot of any page, to help fix broken selectors when a site changes its layout.

### 2. Automatic skill tagging (`backend/src/scripts/tagJobSkills.js`)
- **Explicit rule**: a skill, or one of its aliases, found in the job text is tagged as *mandatory*.
- **Role rule**: core skills inferred from the job title are tagged as *optional* (estimated).
- Gives each job **one industry category** based on keywords in its title.
- The original skill labels from the job site are kept in `raw_job_skills` and mapped to the internal skill catalogue, so unmatched labels still appear on the Job Detail page.

### 3. Rule-Based Expert System (`backend/src/rbes/engine.js`)
Each job gets a match score from 0 to 100% from four weighted rule sets:

| Rule set | Weight | Logic (simplified) |
|---|---|---|
| Skill gap analysis | 50% | Share of required skills the user has |
| Location proximity | 20% | Exact match → same-region group (e.g. Selangor / Shah Alam / Petaling Jaya) → different location |
| Salary fit | 15% | Job's top salary compared with the user's expected minimum |
| Work-type preference | 15% | Remote / Hybrid / On-site match |

The engine returns the matched, missing and "to strengthen" skills, plus a readable explanation of each rule. It also marks when skills were **estimated** rather than taken from the job site.

### 4. Web application (`frontend/`)
- **Registration in several steps**: account details, job preferences (work type, location, salary range, employment types), then skills and languages.
- **Login with JWT**; passwords are hashed with bcrypt.
- **Dashboard**: saved, applied and match counts, plus the top recommended matches.
- **Browse Jobs**: search and filter by work type, employment type, location, category and source, with pagination.
- **Job Detail**: RBES score breakdown, matched and missing skills, original skill labels from the source site, and a link to the original listing.
- **Saved Jobs**: bookmarks with *Applied / Not Applied* tabs, so users can record applications they made on the external site.
- **Compare Jobs**: compare selected saved jobs side by side.
- **Profile**: edit account details, preferences and skills.

### 5. Telegram bot (`backend/src/bot/`)
- Built with **Telegraf**, using the same database and RBES engine as the web app.
- Commands: `/start`, `/help`, `/link <email>`, `/profile`, `/matches`, `/alerts`, `/unlink`.
- `/matches` lists the top five jobs with inline **"Why?"** (score explanation) and **"Save"** buttons.
- **Notification worker** (`notifyNewMatches.js`): checks for new tagged jobs at a set interval, scores them for every linked user who has alerts on, and sends jobs above a threshold you can configure (`TELEGRAM_MIN_MATCH`, default 70%). Every notification is recorded so the same job is never sent twice.

> **Note:** users register on the **website**. The bot then *links* an existing account to a Telegram chat. It does not create accounts.

---

## Technologies and Tools

| Layer | Technology |
|---|---|
| Backend runtime | Node.js (tested on v24; v18+ recommended) |
| API framework | Express 5 |
| Database | MySQL (via `mysql2/promise` connection pool) |
| Authentication | JSON Web Tokens (`jsonwebtoken`), `bcryptjs` |
| Web scraping | Puppeteer, `puppeteer-extra`, `puppeteer-extra-plugin-stealth` |
| Telegram bot | Telegraf 4 |
| Frontend | React 19, React Router 7, Vite 8, CSS Modules, `lucide-react` icons |
| Tooling | ESLint, `concurrently` (runs API and web app together), Laragon (local MySQL) |

---

## System Architecture and Workflow

```mermaid
flowchart LR
    subgraph Sources[External job sites]
        MK[MauKerja]
        HD[Hiredly]
        MF[MYFutureJobs]
        JS[JobStreet]
    end

    Sources -->|Puppeteer scrapers| DB[(MySQL<br/>jobradar)]
    DB -->|tagJobSkills.js<br/>+ detail scrapers| DB

    DB --> RBES[RBES engine<br/>rbes/engine.js]
    RBES --> API[Express REST API<br/>/api/*]
    API --> WEB[React web app]

    RBES --> BOT[Telegram bot<br/>bot.js]
    RBES --> NOTIFY[Notification worker<br/>notifyNewMatches.js]
    BOT --> TG((Telegram users))
    NOTIFY --> TG
```

**Data pipeline**

1. **Scrape**: `runScraper.js` (one site and keyword) or `runBatch.js` (all sites and industries) inserts listings into `job_listings`.
2. **Tag**: `tagJobSkills.js` links jobs to catalogue skills and gives each job an industry category.
3. **Enrich** (optional): the detail scrapers replace estimated skills with the real skills from the job site, and fill in missing salary or location.
4. **Match**: the RBES engine scores jobs for each user when they are requested.
5. **Deliver**: the web app, the `/matches` bot command, and push alerts from the notification worker.

### REST API overview

| Prefix | Endpoints | Auth |
|---|---|---|
| `/api/health` | Health check | — |
| `/api/auth` | `check-email`, `register`, `login`, `me`, `profile`, `account` | `me`, `profile`, `account` need JWT |
| `/api/jobs` | List / filter jobs, list sources, job by id | Public |
| `/api/skills` | Skill catalogue, get / save the user's skills | `/my` needs JWT |
| `/api/matching` | `recommended`, `compare`, `rbes/:jobId` | JWT |
| `/api/saved` | Save / unsave, check, mark as applied | JWT |

---

## Project Folder Structure

```
jobradar/
├── package.json              # Root scripts: run API + web app together
├── backend/
│   ├── .env.example          # Template for backend environment variables
│   ├── sql/
│   │   ├── schema.sql        # Full schema + skill catalogue seed
│   │   └── add_*.sql         # Incremental migrations for older databases
│   └── src/
│       ├── server.js         # Express app entry point
│       ├── config/db.js      # MySQL connection pool
│       ├── middleware/       # JWT authentication middleware
│       ├── routes/           # Route definitions
│       ├── controllers/      # Request handlers (auth, jobs, skills, saved, matching)
│       ├── rbes/engine.js    # Rule-Based Expert System
│       ├── scrapers/         # Puppeteer scrapers, batch runner, inspector
│       ├── scripts/          # Seeding, skill tagging, data migrations
│       └── bot/              # Telegram bot + notification worker
└── frontend/
    ├── .env.example          # Template for frontend environment variables
    └── src/
        ├── api/auth.js       # API client (all fetch calls)
        ├── pages/            # Dashboard, BrowseJobs, JobDetail, SavedJobs, Compare, Profile, Login, Register
        └── components/       # Sidebar, job cards, stat cards, badges, step progress
```

### Backend scripts

| Script | Purpose |
|---|---|
| `src/scripts/seedJobs.js` | Adds a few sample listings so the UI is not empty during development |
| `src/scripts/tagJobSkills.js` | Tags jobs with skills and an industry category (`--all` re-scans every job) |
| `src/scripts/migrate*.js` | One-off migrations to upgrade a database created from an older schema |
| `src/scrapers/runScraper.js` | Scrapes one site for one keyword |
| `src/scrapers/runBatch.js` | Scrapes all sites for all industry keywords (`--site=`, `--max=`, `--delay=`) |
| `src/scrapers/scrape*Skills.js` / `scrapeMaukerjaDetails.js` | Second-pass enrichment from job detail pages |
| `src/scrapers/inspect.js` | Debugging aid for updating CSS selectors |

---

## Database Overview

The schema is in [`backend/sql/schema.sql`](backend/sql/schema.sql).

| Table | Purpose |
|---|---|
| `users` | Account details and bcrypt password hash |
| `user_profiles` | Job preferences, Telegram chat link, profile completion |
| `user_skills` | User ↔ skill (many-to-many) |
| `user_employment_preferences` | Employment types the user is interested in (none means all) |
| `skills` | Skill catalogue in 5 industries plus languages (seeded by the schema) |
| `job_listings` | Scraped listings, with source and canonical URL for de-duplication |
| `job_skills` | Job ↔ skill, marked as mandatory or optional |
| `raw_job_skills` / `raw_job_skill_mappings` | Original skill labels from the job site and their catalogue mappings |
| `saved_jobs` | Bookmarks and "applied" tracking |
| `course_recommendations` | Optional learning resources for each skill (no seed data included) |
| `telegram_job_notifications` | Log of alerts sent, so the same job is not sent twice |

Migrations for upgrading older databases are in `backend/sql/add_*.sql` and `backend/src/scripts/migrate*.js`.

---

## Installation and Setup

### Prerequisites
- **Node.js** 18 or newer
- **MySQL** 8 (for example through Laragon, XAMPP or a standalone install)
- **Google Chrome / Chromium**: Puppeteer downloads a compatible build automatically during `npm install`
- A **Telegram account** (only needed for the bot)

### 1. Clone and install

```bash
git clone https://github.com/<your-username>/jobradar.git
cd jobradar
npm run install:all      # installs root, backend and frontend dependencies
```

### 2. Create the database

```bash
mysql -u root -p < backend/sql/schema.sql
```

This creates every table, including the Telegram notification objects, and seeds the skill catalogue.

### 3. Upgrading an older database (skip for fresh installs)

If your database was created from an earlier version of `schema.sql`, apply the migrations it is missing. These three only add tables or columns, and are safe to run more than once:

```bash
mysql -u root -p jobradar < backend/sql/add_telegram_notifications.sql
npm --prefix backend run migrate:raw-skills
npm --prefix backend run migrate:employment-preferences
```

Two further scripts cover older changes: `migrate:external-applications` and `migrate:duplicate-jobs`. Note that `migrate:duplicate-jobs` **merges and deletes duplicate job listings**, so back up the database before you run it.

### 4. Configure environment variables

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Then edit `backend/.env` with your own values (see the next section).

---

## Environment Variables

### `backend/.env`

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | API port (default `5000`) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Yes | MySQL connection details |
| `JWT_SECRET` | Yes | Long random string used to sign login tokens |
| `JWT_EXPIRES_IN` | Yes | Token lifetime, for example `7d` |
| `FRONTEND_URL` | No | Used in links sent by the bot (default `http://localhost:5173`) |
| `TELEGRAM_BOT_TOKEN` | Bot only | Token from @BotFather |
| `TELEGRAM_MIN_MATCH` | No | Minimum match % for alerts (default `70`) |
| `NOTIFICATION_INTERVAL_MS` | No | How often the worker checks for new jobs, in ms (default `30000`, minimum `5000`) |
| `SCRAPER_HEADFUL` | No | `true` opens a visible browser while scraping (helps with bot detection) |

### `frontend/.env`

| Variable | Description |
|---|---|
| `VITE_API_URL` | Base URL of the API (default `http://localhost:5000/api`) |

> Never commit real `.env` files. Only the `.env.example` templates belong in the repository.

---

## Running the Application

### Start the API and web app together

```bash
npm run dev
```

- Web app: <http://localhost:5173>
- API: <http://localhost:5000/api> (health check: `/api/health`)

You can also start them separately with `npm run dev:api` and `npm run dev:web`.

### Fill the database with jobs

```bash
# Option A: sample data for a quick demo
npm run seed

# Option B: real listings
npm run scrape -- maukerja "customer service"     # one site, one keyword
node backend/src/scrapers/runBatch.js             # every site × every industry keyword

# Then tag skills and categories (required for matching)
node backend/src/scripts/tagJobSkills.js

# Optional: get the real skills / salary from detail pages
node backend/src/scrapers/scrapeMaukerjaSkills.js
node backend/src/scrapers/scrapeHiredlySkills.js
node backend/src/scrapers/scrapeMaukerjaDetails.js
```

Site keys for `npm run scrape`: `maukerja`, `hiredly`, `myfuturejobs`, `jobstreet`.

### Production build of the frontend

```bash
npm --prefix frontend run build      # output goes to frontend/dist/
```

---

## Telegram Bot Setup

1. In Telegram, open **@BotFather**, send `/newbot`, and copy the token it gives you.
2. Put the token in `backend/.env` as `TELEGRAM_BOT_TOKEN=...`.
3. If your database is older than the current `schema.sql`, run the [Telegram migration](#3-upgrading-an-older-database-skip-for-fresh-installs).
4. With the API running, open new terminals and start:

   ```bash
   npm run bot                       # interactive bot
   npm --prefix backend run notify   # optional: new-match alert worker
   ```
5. Register on the website, then send `/link your@email.com` to your bot, followed by `/alerts` to turn on notifications.

| Command | Description |
|---|---|
| `/start`, `/help` | Show the welcome message and command list |
| `/link <email>` | Link this chat to a JobRadar account |
| `/profile` | Show the matching preferences saved on the website |
| `/matches` | Top five matches with "Why?" and "Save" buttons |
| `/alerts` | Turn new-match notifications on or off (`/alerts on`, `off`, `status`) |
| `/unlink` | Disconnect this chat |

More detail: [`backend/src/bot/README.md`](backend/src/bot/README.md).

---

## Screenshots / Demo

> Screenshots will be added. Suggested captures are listed below; save them in `docs/screenshots/`.

| View | File |
|---|---|
| Dashboard with recommended matches | `docs/screenshots/dashboard.png` |
| Browse Jobs with filters | `docs/screenshots/browse-jobs.png` |
| Job Detail with RBES breakdown and skill gap | `docs/screenshots/job-detail.png` |
| Compare Jobs | `docs/screenshots/compare.png` |
| Registration (preferences / skills step) | `docs/screenshots/register.png` |
| Telegram `/matches` and a new-match alert | `docs/screenshots/telegram-bot.png` |

<!--
After adding images, replace the table above with, for example:
![Dashboard](docs/screenshots/dashboard.png)
-->

---

## Project Status and Known Limitations

**Status:** working prototype, built and tested for **local** use. It has not been deployed publicly.

Known limitations:
- **Telegram linking uses email only.** This is fine for a local demo, but a public deployment should use a one-time code generated by the website.
- **Scrapers depend on each site's current HTML.** Selectors may break when a site changes its layout. JobStreet uses bot detection and may need `SCRAPER_HEADFUL=true`.
- **Course recommendations** are supported by the schema and the UI, but no course data is included.
- The `users.role` column includes `employer` and `admin` values, but only the **job seeker** role is used.
- There are no automated tests yet.

---

## Future Improvements

These are planned ideas and are **not implemented yet**:

- Link Telegram accounts with a one-time code instead of an email address
- Schedule scraping and tagging automatically (for example with cron or a job queue)
- Add unit tests for the RBES rules and integration tests for the API
- Add course recommendation data for common skill gaps
- Deploy with Docker and environment-based configuration
- Add employer and admin roles
- Use weighted or semantic skill matching instead of exact catalogue matches

---

## Author

**NUR FARAH AISYAH BINTI SHARUDIN**: Bachelor of Computer Science (Hons.) Netcentric Computing, Universiti Teknologi MARA (UiTM), 2027

- GitHub: [@your-username](https://github.com/your-username)
- LinkedIn: [linkedin.com/in/your-profile](https://www.linkedin.com/in/your-profile)

---

### Disclaimer

JobRadar was built for educational purposes. Job listings belong to their original publishers, and the job sites are only accessed to demonstrate scraping techniques. This repository does not include any scraped data. Anyone running the scrapers should follow each site's terms of service and `robots.txt`.
