/**
 * ============================================================
 * MauKerja Skill Scraper — real "Kemahiran" skills (2nd pass)
 * ============================================================
 * Visits each MauKerja job's DETAIL page, reads the real skills
 * from its "Kemahiran" section, and combines them with any skills
 * explicitly stated in the job TITLE (e.g. "Java", "Mandarin"). Every
 * source label is preserved, while recognized catalogue skills are saved
 * as mandatory for RBES and replace the earlier title-inferred guesses.
 *
 * Jobs with no Kemahiran section keep their inferred tags.
 *
 * Run AFTER scraping + tagging:
 *   node src/scrapers/scrapeMaukerjaSkills.js          (only jobs not yet scraped)
 *   node src/scrapers/scrapeMaukerjaSkills.js --all    (re-scrape every job)
 *   node src/scrapers/scrapeMaukerjaSkills.js --limit=5
 *   node src/scrapers/scrapeMaukerjaSkills.js --url="<detail url>"   (dry run, prints only)
 * ============================================================
 */
require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());
const pool = require('../config/db');
const { replaceRawJobSkills } = require('./rawSkillStore');

// Map MauKerja's / title wording -> your catalogue skill names.
const ALIASES = {
  // IT & Technology
  'React.js': ['react', 'reactjs'],
  'Node.js': ['node', 'nodejs'],
  'JavaScript': ['javascript', 'typescript'],
  'HTML & CSS': ['html', 'html5', 'css', 'css3', 'html/css', 'responsive design', 'front-end development', 'front end development'],
  'Git & Version Control': ['git', 'github', 'version control'],
  'REST APIs': ['rest api', 'rest apis', 'restful', 'api'],
  'Data Analysis': ['data cleaning', 'statistical analysis', 'data management'],
  'Cloud Computing': ['cloud technologies'],
  'Power BI': ['power bi', 'powerbi'],
  'Tableau': ['tableau'],
  'Business Intelligence': ['business intelligence'],
  'Agile Methodologies': ['agile', 'scrum'],
  'Data Visualization': ['data visualization', 'data visualisation', 'data viz'],
  'MySQL': ['mysql'],
  'C# / .NET': ['c#', '.net', '.net core', 'asp.net', 'webapi', 'dotnet'],
  // Administration & Clerical
  'Microsoft Excel': ['excel', 'ms excel'],
  'Microsoft Word': ['ms word'],
  'Microsoft PowerPoint': ['powerpoint', 'power point', 'ppt'],
  'Microsoft Office': ['microsoft office', 'ms office', 'microsoft office suite', 'office suite', 'microsoft outlook'],
  'Record Keeping': ['record keeping', 'recordkeeping'],
  'Office Management': ['office management'],
  'Data Entry': ['data entry'],
  // Customer Service
  'Call Center Operations': ['call center', 'call centre', 'contact center', 'contact centre', 'inbound call', 'outbound calling'],
  // Finance & Accounting
  'Bookkeeping': ['book keeping'],
  'Accounts Payable': ['account payable', 'accounts payable'],
  'Accounts Receivable': ['account receivable', 'accounts receivable'],
  'Financial Reporting': ['financial report'],
  'Financial Analysis': ['financial management', 'financial planning', 'corporate finance'],
  'Bank Reconciliation': ['reconciliation', 'account reconciliation'],
  'Payroll Processing': ['payroll'],
  'Budgeting & Forecasting': ['budgeting', 'forecasting'],
  'AutoCount Software': ['autocount'],
  'MYOB Accounting': ['myob'],
  'E-invoice': ['e-invoice', 'einvoice', 'e invoice'],
  'General Ledger': ['general ledger'],
  'Cash Flow Management': ['cash flow'],
  'Tax Compliance': ['tax compliance'],
  'QuickBooks': ['quickbooks', 'quick books'],
  'UBS Accounting': ['ubs'],
  // Sales & Marketing
  'Digital Marketing': ['digital marketing', 'marketing', 'marketing strategy'],
  'Social Media Marketing': ['social media', 'facebook', 'instagram', 'tiktok', 'xiaohongshu'],
  'CRM Software': ['crm'],
  'Content Marketing': ['content strategy', 'content development'],
  'Content Creation': ['content creation'],
  'Google Analytics': ['google analytics'],
  'PPC Advertising': ['ppc', 'pay-per-click', 'pay per click', 'digital advertising'],
  'Canva': ['canva'],
  'Video Editing': ['video editing', 'video production', 'videography'],
  'Sales Negotiation': ['sales prospecting', 'sales strategy', 'sales process', 'sales pitching', 'outside sales', 'sales funnel'],
  // Languages
  'Mandarin Proficiency': ['mandarin', 'chinese speaking'],
  'Cantonese Proficiency': ['cantonese'],
  'Tamil Proficiency': ['tamil'],
  'Bahasa Malaysia Proficiency': ['bahasa malaysia', 'bahasa melayu'],
  'English Proficiency': ['english speaking', 'fluent english'],
};

function contains(text, phrase) {
  const p = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`, 'i').test(text);
}

// which catalogue skills are named in a piece of text (pills or title)?
function matchSkills(texts, skills) {
  const ids = new Set();
  for (const skill of skills) {
    const needles = [skill.skill_name, ...(ALIASES[skill.skill_name] || [])];
    if (texts.some((t) => needles.some((n) => contains(t, n)))) ids.add(skill.skill_id);
  }
  return ids;
}

async function replaceRawSkills(conn, jobId, labels, skills) {
  await conn.query('DELETE FROM raw_job_skills WHERE job_id = ?', [jobId]);

  const uniqueLabels = [...new Map(labels.map((label) => [label.toLocaleLowerCase(), label])).values()];
  for (const label of uniqueLabels) {
    const [result] = await conn.query(
      'INSERT INTO raw_job_skills (job_id, skill_name) VALUES (?, ?)',
      [jobId, label]
    );
    const mappedIds = matchSkills([label], skills);
    for (const skillId of mappedIds) {
      await conn.query(
        'INSERT INTO raw_job_skill_mappings (raw_skill_id, skill_id) VALUES (?, ?)',
        [result.insertId, skillId]
      );
    }
  }
}

async function extractKemahiran(browser, url) {
  const page = await newPage(browser);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
    // let the Vue app finish rendering the Kemahiran section
    await page.waitForFunction(
      () => [...document.querySelectorAll('p')].some((p) => /^(kemahiran|skills)$/i.test(p.textContent.trim())),
      { timeout: 9000 }
    ).catch(() => {});
    await new Promise((r) => setTimeout(r, 400));

    return await page.evaluate(() => {
      const heading = [...document.querySelectorAll('p')]
        .find((p) => /^(kemahiran|skills)$/i.test(p.textContent.trim()));
      if (!heading) return [];
      const container = heading.nextElementSibling;
      if (!container) return [];

      // Skill pills live at varying nesting depths — read every span, then
      // filter out anything that isn't a clean skill tag.
      const names = [...container.querySelectorAll('span')]
        .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
        .filter((t) => t && t.length >= 2 && t.length <= 40)
        .filter((t) => !/^[*\-\u2022\d]/.test(t))
        .filter((t) => !t.includes('**'))
        .filter((t) => !/[.:!?]$/.test(t))
        .filter((t) => t.split(' ').length <= 4);
      return [...new Set(names)];
    });
  } finally {
    await page.close().catch(() => {});
  }
}

async function launchBrowser() {
  return puppeteer.launch({
    headless: process.env.SCRAPER_HEADFUL === 'true' ? false : 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
}

async function newPage(browser) {
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36');
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'ms-MY,ms;q=0.9,en;q=0.8' });
  return page;
}

async function run() {
  const skillsRes = await pool.query('SELECT skill_id, skill_name FROM skills');
  const skills = skillsRes[0];
  const nameById = Object.fromEntries(skills.map((s) => [s.skill_id, s.skill_name]));

  // ---- DRY RUN: inspect one page, print everything, write nothing ----
  const urlArg = process.argv.find((a) => a.startsWith('--url='));
  if (urlArg) {
    const url = urlArg.split('=').slice(1).join('=');
    const browser = await puppeteer.launch({
      headless: process.env.SCRAPER_HEADFUL === 'true' ? false : 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    console.log(`\nInspecting: ${url}\n`);
    const pills = await extractKemahiran(browser, url);
    console.log('Kemahiran pills found on page:');
    console.log(pills.length ? pills.map((p) => '  - ' + p).join('\n') : '  (none)');
    const scraped = matchSkills(pills, skills);
    console.log('\nMapped from page -> catalogue:');
    console.log(scraped.size ? [...scraped].map((id) => '  + ' + nameById[id]).join('\n') : '  (none)');
    await browser.close();
    await pool.end();
    process.exit(0);
  }

  // ---- AUDIT: collect every Kemahiran pill across jobs, report UNMATCHED by frequency ----
  if (process.argv.includes('--audit')) {
    const auditLimitArg = process.argv.find((a) => a.startsWith('--limit='));
    const auditLimit = auditLimitArg ? parseInt(auditLimitArg.split('=')[1], 10) : null;
    const catArg = process.argv.find((a) => a.startsWith('--category='));
    const category = catArg ? catArg.split('=').slice(1).join('=').replace(/^["']|["']$/g, '') : null;

    const where = ["source_name = 'MauKerja'", 'source_url IS NOT NULL'];
    const params = [];
    if (category) { where.push('category = ?'); params.push(category); }

    let auditJobs = (await pool.query(
      `SELECT source_url FROM job_listings WHERE ${where.join(' AND ')}`, params
    ))[0];
    if (auditLimit) auditJobs = auditJobs.slice(0, auditLimit);

    console.log(`Auditing pills across ${auditJobs.length} MauKerja job(s)` +
      (category ? ` in "${category}"` : ' (all industries)') + '...\n');
    const browser = await puppeteer.launch({
      headless: process.env.SCRAPER_HEADFUL === 'true' ? false : 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const freq = {};        // pill text -> count
    for (const job of auditJobs) {
      let pills = [];
      try { pills = await extractKemahiran(browser, job.source_url); } catch (_) {}
      for (const pill of pills) freq[pill] = (freq[pill] || 0) + 1;
      process.stdout.write('.');
      await new Promise((r) => setTimeout(r, 400));
    }
    await browser.close();

    // split into matched (already in catalogue) vs unmatched
    const unmatched = [];
    for (const [pill, count] of Object.entries(freq)) {
      const hit = matchSkills([pill], skills).size > 0;
      if (!hit) unmatched.push([pill, count]);
    }
    unmatched.sort((a, b) => b[1] - a[1]);

    console.log('\n\n============ UNMATCHED PILLS (not in your catalogue) ============');
    console.log('count  skill');
    for (const [pill, count] of unmatched) {
      console.log(String(count).padStart(5) + '  ' + pill);
    }
    console.log('================================================================');
    console.log('Add the SPECIFIC, differentiating ones (skip generic soft skills');
    console.log('like Teamwork / Communication that nearly every job lists).');
    await pool.end();
    process.exit(0);
  }

  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : null;
  const scanAll = process.argv.includes('--all');

  const sql = scanAll
    ? "SELECT j.job_id, j.title, j.source_url FROM job_listings j WHERE j.source_name = 'MauKerja' AND j.source_url IS NOT NULL ORDER BY j.job_id DESC"
    : `SELECT j.job_id, j.title, j.source_url FROM job_listings j
       LEFT JOIN raw_job_skills r ON r.job_id = j.job_id
       WHERE j.source_name = 'MauKerja' AND j.source_url IS NOT NULL AND r.job_id IS NULL
       GROUP BY j.job_id
       ORDER BY j.job_id DESC`;
  let jobs = (await pool.query(sql))[0];
  if (limit) jobs = jobs.slice(0, limit);
  const startArg = process.argv.find((a) => a.startsWith('--start='));
  const startFrom = startArg ? parseInt(startArg.split('=')[1], 10) : 0;
  if (startFrom > 0) jobs = jobs.slice(startFrom);

  console.log(`Scraping Kemahiran skills from ${jobs.length} MauKerja job(s)${scanAll ? ' (all)' : ' (not yet scraped)'}...\n`);

  let browser = await launchBrowser();
  const RESTART_EVERY = 25;

  const conn = await pool.getConnection();
  let processed = 0, updated = 0, noSection = 0, empty = 0, totalTags = 0;
  const noSectionUrls = [];

  try {
    for (const job of jobs) {
      processed++;
      // recycle the browser periodically so memory can't build to a crash
      if (processed % RESTART_EVERY === 0) {
        await browser.close().catch(() => {});
        await new Promise((r) => setTimeout(r, 800));
        browser = await launchBrowser();
      }
      let pills = [];
      try { pills = await extractKemahiran(browser, job.source_url); }
      catch (err) {
        console.log(`\n  ! job ${job.job_id}: ${err.message} — restarting browser`);
        // any error may mean the browser died — always relaunch fresh, then retry once
        await browser.close().catch(() => {});
        await new Promise((r) => setTimeout(r, 800));
        browser = await launchBrowser();
        try { pills = await extractKemahiran(browser, job.source_url); }
        catch (_) { /* skip this one, browser is fresh for the next */ }
      }

      if (pills.length === 0) { noSection++; noSectionUrls.push(job.source_url); process.stdout.write('.'); continue; }

      // Preserve every source label, including labels outside our catalogue.
      await replaceRawJobSkills(conn, job.job_id, pills.map((name) => ({
        name,
        skillIds: [...matchSkills([name], skills)],
      })));

      // real skills from the page + skills explicitly stated in the title
      const scraped = matchSkills(pills, skills);
      const titleExplicit = matchSkills([job.title || ''], skills);
      const finalIds = new Set([...scraped, ...titleExplicit]);

      await conn.beginTransaction();
      try {
        // Preserve every source label, including labels outside our catalogue.
        await replaceRawSkills(conn, job.job_id, pills, skills);

        // Only catalogue skills participate in RBES. If none map, retain the
        // earlier inferred tags while still exposing the raw source labels.
        if (finalIds.size > 0) {
          await conn.query('DELETE FROM job_skills WHERE job_id = ?', [job.job_id]);
          for (const id of finalIds) {
            await conn.query(
              'INSERT IGNORE INTO job_skills (job_id, skill_id, is_mandatory) VALUES (?, ?, 1)',
              [job.job_id, id]
            );
            totalTags++;
          }
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      }

      if (finalIds.size === 0) { empty++; process.stdout.write('x'); continue; }
      updated++;
      process.stdout.write('S');
      await new Promise((r) => setTimeout(r, 500));
    }

    console.log('\n\n==================== RESULT ====================');
    console.log(`Detail pages visited:        ${processed}`);
    console.log(`Jobs updated with real data: ${updated}  (${totalTags} mandatory links)`);
    console.log(`No Kemahiran section:        ${noSection}  (kept inferred skills)`);
    console.log(`No catalogue match:          ${empty}  (kept inferred skills)`);
    console.log('===============================================');
    console.log('Legend:  S = updated   . = no section   x = no catalogue match');
    if (noSectionUrls.length) {
      console.log('\nSample "no section" URLs (open one to check if expired or in English):');
      noSectionUrls.slice(0, 5).forEach((u) => console.log('  ' + u));
    }
  } finally {
    conn.release();
    await browser.close();
    await pool.end();
    process.exit(0);
  }
}

run();
