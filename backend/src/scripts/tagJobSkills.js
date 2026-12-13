/**
 * ============================================================
 * Skill Tagger — links jobs to skills (fills job_skills)
 * ============================================================
 * Scraped jobs arrive with no skills, so the recommender can't
 * score them on skill match. This tags each job using two rules:
 *
 *   1) EXPLICIT  — a skill (or an alias) appears in the job text
 *                  -> tagged as MANDATORY (is_mandatory = 1)
 *   2) ROLE      — the role in the title maps to core skills
 *                  -> tagged as OPTIONAL  (is_mandatory = 0)
 *
 * Mandatory wins if a skill is found by both.
 *
 * Usage:
 *   node src/scripts/tagJobSkills.js         (only untagged jobs)
 *   node src/scripts/tagJobSkills.js --all   (re-scan every job)
 * ============================================================
 */
require('dotenv').config();
const pool = require('../config/db');

// Aliases for skills whose name rarely appears verbatim in job text.
// key = exact skill_name in the DB, value = extra strings to look for.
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

// Role rules: if any keyword is in the TITLE, attach these skills (optional).
// Skill names must exactly match rows in the skills table.
const ROLE_RULES = [
  // --- IT & Technology ---  (skills[0..core-1] = mandatory)
  { when: ['front end', 'frontend', 'front-end'], core: 2, skills: ['HTML & CSS', 'JavaScript', 'React.js'] },
  { when: ['back end', 'backend', 'back-end'], core: 2, skills: ['Node.js', 'SQL', 'REST APIs'] },
  { when: ['full stack', 'fullstack', 'full-stack'], core: 2, skills: ['JavaScript', 'SQL', 'React.js', 'Node.js'] },
  { when: ['developer', 'programmer', 'software engineer', 'software engineering', 'software development', 'pembangun', 'pembangun web', 'pembangun perisian', 'pembangun aplikasi'], core: 1, skills: ['JavaScript', 'Git & Version Control', 'SQL'] },
  { when: ['data analyst', 'data science', 'data scientist', 'analyst', 'analytic', 'analytics', 'business intelligence', 'reporting analyst', 'analisis data', 'pemprosesan data'], core: 2, skills: ['SQL', 'Data Analysis', 'Microsoft Excel'] },
  { when: ['mobile', 'android', 'ios app'], core: 1, skills: ['Mobile App Development'] },
  { when: ['devops', 'cloud engineer'], core: 1, skills: ['Cloud Computing', 'Git & Version Control'] },
  { when: ['cyber', 'security analyst', 'information security'], core: 1, skills: ['Cybersecurity'] },

  // --- Sales & Marketing ---
  { when: ['digital marketing', 'performance marketer', 'performance marketing', 'pemasaran digital'], core: 1, skills: ['Digital Marketing', 'SEO', 'Social Media Marketing'] },
  { when: ['marketing', 'pemasaran', 'media sosial', 'telemarketing'], core: 1, skills: ['Digital Marketing', 'Content Marketing', 'Social Media Marketing'] },
  { when: ['content', 'copywriter', 'copywriting', 'penulis'], core: 1, skills: ['Copywriting', 'Content Marketing'] },
  { when: ['sales executive', 'sales representative', 'sales consultant', 'salesperson', 'sales support', 'head of sales', 'jualan', 'eksekutif jualan'], core: 1, skills: ['Sales Negotiation', 'Lead Generation', 'CRM Software'] },
  { when: ['business development'], core: 1, skills: ['Business Development', 'Lead Generation'] },
  { when: ['brand'], core: 1, skills: ['Brand Management'] },

  // --- Administration & Clerical ---
  { when: ['admin assistant', 'administrative', 'admin clerk', 'general clerk', 'clerk', 'admin', 'admin executive', 'admin officer', 'administration executive', 'office administration', 'pentadbiran', 'pembantu tadbir', 'kerani', 'tadbir'], core: 2, skills: ['Microsoft Excel', 'Office Administration', 'Microsoft Word', 'Data Entry'] },
  { when: ['data entry', 'kemasukan data'], core: 1, skills: ['Data Entry', 'Typing', 'Microsoft Excel'] },
  { when: ['secretary', 'personal assistant'], core: 1, skills: ['Calendar Management', 'Minute Taking', 'Scheduling'] },
  { when: ['receptionist'], core: 1, skills: ['Communication', 'Office Administration', 'Scheduling'] },
  { when: ['warehouse', 'inventory', 'store keeper', 'storekeeper'], core: 1, skills: ['Inventory Management', 'Records Management'] },

  // --- Customer Service ---
  { when: ['customer service', 'customer support', 'customer care', 'customer experience', 'customer relations', 'customer happiness', 'khidmat pelanggan', 'perkhidmatan pelanggan'], core: 2, skills: ['Communication', 'Complaint Resolution', 'Call Handling', 'Product Knowledge'] },
  { when: ['call center', 'call centre'], core: 1, skills: ['Call Handling', 'Communication', 'Active Listening'] },
  { when: ['live chat', 'chat support'], core: 1, skills: ['Live Chat Support', 'Communication'] },
  { when: ['help desk', 'helpdesk', 'technical support', 'it support'], core: 1, skills: ['Help Desk Support', 'Ticketing Systems', 'Product Knowledge'] },

  // --- Finance & Accounting ---
  { when: ['accountant', 'accounting', 'account assistant', 'account executive', 'accounts executive', 'akauntan', 'akaun', 'eksekutif akaun'], core: 2, skills: ['Bookkeeping', 'Financial Reporting', 'Taxation', 'AutoCount Software'] },
  { when: ['audit', 'auditor'], core: 1, skills: ['Auditing', 'Financial Reporting'] },
  { when: ['payroll'], core: 1, skills: ['Payroll Processing'] },
  { when: ['finance', 'financial', 'kewangan'], core: 1, skills: ['Financial Analysis', 'Financial Reporting', 'Budgeting & Forecasting'] },
  { when: ['tax', 'taxation'], core: 1, skills: ['Taxation'] },
];

// Keyword -> industry, used to give each job ONE real category.
// Order matters only for tie-breaking (earlier wins on equal counts).
const CATEGORY_KEYWORDS = {
  'IT & Technology': ['developer', 'programmer', 'software', 'software engineer', 'frontend', 'front end', 'backend', 'back end', 'full stack', 'data analyst', 'analyst', 'analytic', 'analytics', 'data science', 'data scientist', 'business intelligence', 'mobile', 'android', 'ios', 'flutter', 'devops', 'cloud', 'cyber', 'security', 'it support', 'it officer', 'web', 'pembangun', 'analisis data', 'pemprosesan data'],
  'Sales & Marketing': ['marketing', 'pemasaran', 'sales', 'jualan', 'seo', 'social media', 'media sosial', 'content', 'copywriter', 'copywriting', 'brand', 'business development', 'telemarketing', 'performance marketer'],
  'Administration & Clerical': ['admin', 'administrative', 'administration', 'pentadbiran', 'tadbir', 'kerani', 'clerk', 'data entry', 'kemasukan data', 'secretary', 'personal assistant', 'receptionist', 'inventory', 'warehouse', 'store keeper', 'storekeeper', 'filing'],
  'Customer Service': ['customer service', 'customer support', 'customer care', 'customer experience', 'customer relations', 'customer happiness', 'khidmat pelanggan', 'perkhidmatan pelanggan', 'call center', 'call centre', 'live chat', 'chat support', 'help desk', 'helpdesk', 'technical support'],
  'Finance & Accounting': ['account', 'akaun', 'accounting', 'accountant', 'akauntan', 'audit', 'auditor', 'payroll', 'finance', 'financial', 'kewangan', 'tax', 'taxation', 'bookkeeping', 'mortgage'],
};

// Pick the single best-fitting industry for a title (most keyword hits wins).
function categoryFor(title) {
  const t = (title || '').toLowerCase();
  let best = null, bestCount = 0;
  for (const [cat, kws] of Object.entries(CATEGORY_KEYWORDS)) {
    const count = kws.reduce((n, kw) => n + (contains(t, kw) ? 1 : 0), 0);
    if (count > bestCount) { best = cat; bestCount = count; }
  }
  return best; // null if nothing matched (out of scope)
}

// word-boundary match: does `phrase` appear as a token in `text`?
function contains(text, phrase) {
  const p = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`, 'i').test(text);
}

async function run() {
  const scanAll = process.argv.includes('--all');

  const [skills] = await pool.query('SELECT skill_id, skill_name FROM skills');
  const idByName = {};
  skills.forEach((s) => { idByName[s.skill_name] = s.skill_id; });

  // sanity-check role rules reference real skills
  for (const rule of ROLE_RULES) {
    for (const name of rule.skills) {
      if (!idByName[name]) console.warn(`! Role rule references unknown skill: "${name}"`);
    }
  }

  // which jobs to process
  const sql = scanAll
    ? 'SELECT job_id, title, description FROM job_listings'
    : `SELECT j.job_id, j.title, j.description FROM job_listings j
       LEFT JOIN job_skills js ON js.job_id = j.job_id
       WHERE js.job_id IS NULL`;
  const [jobs] = await pool.query(sql);

  console.log(`Tagging ${jobs.length} job(s)${scanAll ? ' (all)' : ' (untagged only)'}...\n`);

  const conn = await pool.getConnection();
  let taggedJobs = 0, totalTags = 0, zeroSkillJobs = 0;

  try {
    for (const job of jobs) {
      const title = (job.title || '').toLowerCase();
      const text = `${title} ${(job.description || '').toLowerCase()}`;

      // skill_id -> is_mandatory (true wins)
      const picked = new Map();

      // Layer 1: explicit skill mentions (mandatory)
      for (const s of skills) {
        const needles = [s.skill_name, ...(ALIASES[s.skill_name] || [])];
        if (needles.some((n) => contains(text, n))) picked.set(s.skill_id, true);
      }

      // Layer 2: role inference from the title (optional)
      for (const rule of ROLE_RULES) {
        if (rule.when.some((kw) => contains(title, kw))) {
          rule.skills.forEach((name, idx) => {
            const id = idByName[name];
            if (!id) return;
            const isCore = idx < (rule.core || 0);
            if (isCore) picked.set(id, true);              // core skill -> mandatory
            else if (!picked.has(id)) picked.set(id, false); // supporting -> optional
          });
        }
      }

      if (picked.size === 0) { zeroSkillJobs++; continue; }

      for (const [skillId, mandatory] of picked) {
        try {
          await conn.query(
            'INSERT IGNORE INTO job_skills (job_id, skill_id, is_mandatory) VALUES (?, ?, ?)',
            [job.job_id, skillId, mandatory ? 1 : 0]
          );
          totalTags++;
        } catch (err) {
          console.error(`  ! failed tagging job ${job.job_id}: ${err.message}`);
        }
      }
      taggedJobs++;
    }

    // ---- Pass 2: assign each job a single industry category ----
    const catSql = scanAll
      ? 'SELECT job_id, title FROM job_listings'
      : 'SELECT job_id, title FROM job_listings WHERE category IS NULL';
    const [catJobs] = await conn.query(catSql);
    let categorized = 0, uncategorized = 0;
    for (const job of catJobs) {
      const cat = categoryFor(job.title);
      if (!cat) { uncategorized++; continue; }
      await conn.query('UPDATE job_listings SET category = ? WHERE job_id = ?', [cat, job.job_id]);
      categorized++;
    }

    console.log('==================== RESULT ===================='.replace('====','===='));
    console.log(`Jobs categorized:   ${categorized} (${uncategorized} left uncategorized / out of scope)`);
    console.log(`Jobs tagged:        ${taggedJobs}`);
    console.log(`Total skill links:  ${totalTags}`);
    console.log(`Avg skills/job:     ${taggedJobs ? (totalTags / taggedJobs).toFixed(1) : 0}`);
    console.log(`Jobs with 0 skills: ${zeroSkillJobs}  (title matched no rule — add a keyword if high)`);
    console.log('===============================================');
  } finally {
    conn.release();
    await pool.end();
    process.exit(0);
  }
}

run();