/**
 * Seeds job_listings with sample data so Browse Jobs page
 * has content to display immediately during development.
 *
 * Usage: node src/scripts/seedJobs.js
 */
require('dotenv').config();
const pool = require('../config/db');
const { canonicalizeSourceUrl } = require('../scrapers/jobIdentity');

const sampleJobs = [
  {
    source: 'scraped', source_name: 'MauKerja', source_url: 'https://www.maukerja.my/en/job/sample-1',
    title: 'Admin Assistant', company_name: 'ABC Sdn Bhd',
    description: null,
    work_type: 'On-site', employment_type: 'Full-time', location: 'Johor Bahru',
    salary_min: 1800, salary_max: 2200,
  },
  {
    source: 'scraped', source_name: 'Hiredly', source_url: 'https://hiredly.com/job/sample-2',
    title: 'UI/UX Designer', company_name: 'Creative Studio',
    description: null,
    work_type: 'Remote', employment_type: 'Contract', location: 'Penang',
    salary_min: 2800, salary_max: 4000,
  },
  {
    source: 'scraped', source_name: 'MYFutureJobs', source_url: 'https://www.myfuturejobs.gov.my/job/sample-3',
    title: 'IT Support Technician', company_name: 'Tech Solutions Sdn Bhd',
    description: null,
    work_type: 'On-site', employment_type: 'Full-time', location: 'Selangor',
    salary_min: 2000, salary_max: 2500,
  },
];

async function seed() {
  const conn = await pool.getConnection();
  try {
    const [existing] = await conn.query('SELECT COUNT(*) AS count FROM job_listings');
    if (existing[0].count > 0) {
      console.log(`job_listings already has ${existing[0].count} rows. Skipping seed.`);
      console.log('(Delete rows manually first if you want to re-seed.)');
      return;
    }

    for (const job of sampleJobs) {
      await conn.query(
        `INSERT INTO job_listings
          (source, source_name, source_url, canonical_source_url, title, company_name, description,
           work_type, employment_type, location, salary_min, salary_max,
           scraped_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          job.source, job.source_name, job.source_url,
          canonicalizeSourceUrl(job.source_url), job.title,
          job.company_name, job.description, job.work_type,
          job.employment_type, job.location, job.salary_min,
          job.salary_max,
          new Date(),
        ]
      );
    }
    console.log(`Seeded ${sampleJobs.length} job listings.`);
  } finally {
    conn.release();
    process.exit(0);
  }
}

seed();
