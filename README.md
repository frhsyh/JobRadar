# JobRadar — Job Aggregation & Rule-Based Matching Platform

JobRadar is a job aggregation platform that collects job listings from multiple Malaysian employment websites using **web scraping**. It automatically tags job requirements, evaluates job suitability using a **Rule-Based Expert System (RBES)**, and delivers personalised job recommendations through a React web application and Telegram bot.

Built as an academic project to explore full-stack development, web scraping, database management and intelligent job matching.

## Key Features

### 1. Multi-Source Web Scraping
- Collects job listings from **MauKerja, Hiredly, MYFutureJobs and JobStreet** using Puppeteer.
- Supports batch scraping across multiple industries and job keywords.
- Extracts job details such as title, company, location, salary and required skills.
- Removes duplicate listings to maintain cleaner job data.

### 2. Automatic Skill Tagging
- Identifies skills mentioned in job descriptions.
- Categorises skills as mandatory or optional based on matching rules.
- Organises job listings by industry.
- Preserves original skill labels from the source websites.

### 3. Rule-Based Expert System (RBES)

JobRadar evaluates job suitability using four weighted criteria to generate a match score between 0% and 100%.

| Matching Criteria | Weight |
|---|---:|
| Skill Gap Analysis | 50% |
| Location Proximity | 20% |
| Salary Preference | 15% |
| Work Type Preference | 15% |
| **Total** | **100%** |

The matching system also provides:
- Overall job match percentage.
- Matched and missing skills.
- Skill gap information.
- Explanations of how the matching score is calculated.

### 4. Web Application
- User registration and login.
- Personalised dashboard with recommended jobs.
- Job browsing with search and filtering options.
- Detailed job information and matching score breakdown.
- Save jobs and track application status.
- Compare selected job listings.
- Manage profile, skills and employment preferences.

### 5. Telegram Bot & Notifications
- Link an existing JobRadar account to Telegram.
- View personalised job matches using `/matches`.
- Get explanations for job recommendations.
- Save interesting jobs through Telegram.
- Enable notifications for newly matched job listings.

## Technologies & Tools

| Category | Technologies |
|---|---|
| Frontend | React.js, React Router, Vite, CSS Modules |
| Backend | Node.js, Express.js |
| Database | MySQL |
| Web Scraping | Puppeteer, Puppeteer Extra |
| Matching System | Rule-Based Expert System (RBES) |
| Authentication | JWT, bcryptjs |
| Telegram Integration | Telegraf |
| Development Tools | VS Code, Laragon, Git, npm |

## System Architecture

JobRadar follows a full-stack architecture that connects external job websites, a web scraping process, a MySQL database, a matching engine and two user-facing interfaces.

```mermaid
flowchart TD
    A[External Job Websites] --> B[Puppeteer Web Scrapers]
    B --> C[(MySQL Database)]
    C --> D[Automatic Skill Tagging]
    D --> E[Rule-Based Expert System]
    E --> F[Express.js REST API]
    F --> G[React Web Application]
    E --> H[Telegram Bot]
    E --> I[Notification Worker]
    H --> J[Users]
    I --> J
```

## Installation & Setup

### Prerequisites
- Node.js 18 or newer
- MySQL 8
- Git
- Telegram account (optional, for bot integration)

### 1. Clone the Repository

```bash
git clone https://github.com/frhsyh/JobRadar.git
cd JobRadar
```

### 2. Install Dependencies

```bash
npm run install:all
```

### 3. Set Up the Database

Create the JobRadar database using the provided SQL schema:

```bash
mysql -u root -p < backend/sql/schema.sql
```

The schema creates the required tables and seeds the skill catalogue.

### 4. Configure Environment Variables

Create your environment files using the example templates:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Update the environment variables with your own database credentials, JWT secret and other required settings.

Refer to the `.env.example` files for the available configuration options.

### 5. Run the Application

Start the backend and frontend together:

```bash
npm run dev
```

Default local addresses:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000/api`

### 6. Populate Job Listings

You can use sample data or scrape job listings from the supported websites.

```bash
# Insert sample job listings
npm run seed

# Scrape job listings
npm run scrape -- maukerja "customer service"

# Tag job skills
node backend/src/scripts/tagJobSkills.js
```

For Telegram integration, refer to [`backend/src/bot/README.md`](backend/src/bot/README.md).

## Screenshots / Demo

Screenshots will be added to demonstrate the main application features.

| Feature | Screenshot |
|---|---|
| Dashboard | Coming soon |
| Browse Jobs | Coming soon |
| Job Details & Match Score | Coming soon |
| Job Comparison | Coming soon |
| Telegram Bot | Coming soon |

## Project Status & Limitations

**Status:** Working prototype tested for local development. Not yet publicly deployed.

Current limitations:
- Web scrapers may require updates when source websites change their page layouts.
- JobStreet may require additional configuration due to bot detection.
- Course recommendation functionality is available in the system structure, but course data has not been populated.
- Employer and administrator roles are not currently implemented.
- Automated software tests have not yet been added.

## Future Improvements

- Introduce automated scraping schedules.
- Improve Telegram account linking with one-time verification codes.
- Add automated testing for the matching engine and API.
- Populate course recommendations for identified skill gaps.
- Deploy the application using Docker.
- Extend the platform with employer and administrator functionality.

## Author

**Nur Farah Aisyah Binti Sharudin**

Bachelor of Computer Science (Hons.) Netcentric Computing  
Universiti Teknologi MARA (UiTM)

- GitHub: [@frhsyh](https://github.com/frhsyh)

## Disclaimer

JobRadar was developed for educational purposes. Job listings belong to their respective publishers. Users running the scrapers should respect the source websites' terms of service and applicable access restrictions. This repository does not include scraped job listing data.
