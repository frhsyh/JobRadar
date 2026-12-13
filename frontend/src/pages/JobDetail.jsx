import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, ExternalLink, CheckCircle2, Loader2, AlertCircle,
  Building2, Users, Star, AlertTriangle, XCircle, BookOpen, ChevronRight, SlidersHorizontal,
  Bookmark, BookmarkCheck, ListChecks,
} from 'lucide-react';
import Sidebar from '../components/Sidebar';
import {
  getJobById, getMe, getToken, logout, getRBESAnalysis,
  saveJob, unsaveJob, checkSaved,
} from '../api/auth';
import styles from './JobDetail.module.css';

// small inline bar for each rule's sub-score
function RuleBar({ label, score }) {
  const color = score >= 75 ? '#16a34a' : score >= 50 ? '#d97706' : '#dc2626';
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
        <span style={{ color: '#475569' }}>{label}</span>
        <span style={{ fontWeight: 600, color }}>{score}%</span>
      </div>
      <div style={{ height: 7, background: '#e2e8f0', borderRadius: 99 }}>
        <div style={{ width: `${score}%`, height: '100%', background: color, borderRadius: 99 }} />
      </div>
    </div>
  );
}

export default function JobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  // Real RBES analysis
  const [rbes, setRbes] = useState(null);
  const [rbesLoading, setRbesLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    getMe(token)
      .then((data) => setUser(data.user))
      .catch(() => { logout(); navigate('/login'); });
  }, [navigate]);

  useEffect(() => {
    getJobById(id)
      .then((data) => setJob(data.job))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  // Fetch the real match analysis from the RBES engine
  useEffect(() => {
    getRBESAnalysis(id, getToken())
      .then((data) => setRbes(data))
      .catch(() => setRbes({ matchScore: null }))
      .finally(() => setRbesLoading(false));
  }, [id]);

  useEffect(() => {
    checkSaved(id, getToken()).then((r) => setSaved(r.saved)).catch(() => {});
  }, [id]);

  const toggleSave = async () => {
    const next = !saved;
    setSaved(next);
    try {
      if (next) await saveJob(id, getToken());
      else await unsaveJob(id, getToken());
    } catch { setSaved(!next); }
  };

  const salaryText = (() => {
    if (!job) return '';
    if (job.salary_min && job.salary_max)
      return `RM ${job.salary_min.toLocaleString()} - ${job.salary_max.toLocaleString()}/month`;
    if (job.salary_min) return `From RM ${job.salary_min.toLocaleString()}/month`;
    return 'Salary not stated';
  })();

  const profileNotReady = rbes && rbes.matchScore === null;
  const sourceSkills = job?.source_skills || [];
  const mappedSourceSkills = sourceSkills.filter((skill) => skill.is_catalogued);
  const unmappedSourceSkills = sourceSkills.filter((skill) => !skill.is_catalogued);
  const checkedSkillCount = mappedSourceSkills.length;
  const matchedSkillCount = rbes?.matched?.length || 0;
  const canCheckSkills = checkedSkillCount > 0;

  return (
    <div className={styles.page}>
      <Sidebar userName={user?.full_name || '...'} profileCompletion={user?.profile_completion ?? 0} />

      <main className={styles.main}>
        <button className={styles.backBtn} onClick={() => navigate('/jobs')}>
          <ArrowLeft size={16} /> Back to Browse Jobs
        </button>

        {loading && (
          <div className={styles.centerState}>
            <Loader2 size={28} className={styles.spin} />
            <p>Loading job details...</p>
          </div>
        )}

        {!loading && error && (
          <div className={styles.centerState}>
            <AlertCircle size={28} />
            <p>{error}</p>
          </div>
        )}

        {!loading && job && (
          <div className={styles.layout}>
            <div className={styles.leftCol}>

              {/* Job Header */}
              <div className={styles.card}>
                <div className={styles.headerTop}>
                  <div>
                    <h1 className={styles.title}>{job.title}</h1>
                    <div className={styles.company}>
                      {job.company_name}
                      {job.location && <span className={styles.dot}>•</span>}
                      {job.location && <span>{job.location}</span>}
                    </div>
                  </div>
                </div>

                <div className={styles.tagRow}>
                  <span className={styles.tag}>{job.work_type}</span>
                  {job.salary_min && <span className={styles.tag}>{salaryText}</span>}
                  <span className={styles.tag}>{job.employment_type}</span>
                </div>

                {job.description && <p className={styles.description}>{job.description}</p>}

                <p className={styles.scrapedNote}>
                  This listing was sourced from {job.source_name}. Full details are available on the original site.
                </p>

                <div className={styles.actionRow}>
                  {job.source_url && (
                    <a href={job.source_url} target="_blank" rel="noopener noreferrer" className={styles.applyBtn}>
                      View on {job.source_name} <ExternalLink size={14} />
                    </a>
                  )}
                  <button className={styles.saveBtn} onClick={toggleSave}>
                    {saved ? <><BookmarkCheck size={16} /> Saved</> : <><Bookmark size={16} /> Save job</>}
                  </button>
                </div>
              </div>

              {/* ===== Match Analysis (real RBES) ===== */}
              <div className={styles.card}>
                <div className={styles.skillGapHeader}>
                  <div className={styles.sectionTitle}>
                    <Star size={18} className={styles.iconPurple} /> Match analysis
                  </div>
                  {!rbesLoading && !profileNotReady && rbes && (
                    <div className={styles.matchScore}>
                      <span className={styles.matchNum}>{rbes.matchScore}%</span>
                      <span className={styles.matchLabel}>MATCH SCORE</span>
                    </div>
                  )}
                </div>

                {rbesLoading && (
                  <div className={styles.centerState}>
                    <Loader2 size={22} className={styles.spin} />
                    <p>Calculating your match...</p>
                  </div>
                )}

                {!rbesLoading && profileNotReady && (
                  <div style={{ padding: '8px 0' }}>
                    <p style={{ color: '#475569', marginBottom: 12 }}>
                      Set your skills, preferred location and salary in your profile
                      so the system can calculate how well you match this job.
                    </p>
                    <Link to="/profile" className={styles.applyBtn} style={{ display: 'inline-flex' }}>
                      <SlidersHorizontal size={15} /> Set up my profile
                    </Link>
                  </div>
                )}

                {!rbesLoading && !profileNotReady && rbes && (
                  <>
                    <p style={{ fontSize: 13, color: '#64748b', marginBottom: 14 }}>
                      Overall fit across four factors — not skills alone:
                    </p>
                    {sourceSkills.length > 0 && canCheckSkills && (
                      <p className={styles.sourceEvidence}>
                        You match {matchedSkillCount} of the {checkedSkillCount} required skill{checkedSkillCount === 1 ? '' : 's'} we can check.
                        {unmappedSourceSkills.length > 0 && (
                          <> {unmappedSourceSkills.length} other required skill{unmappedSourceSkills.length === 1 ? ' is' : 's are'} shown below.</>
                        )}
                      </p>
                    )}
                    {sourceSkills.length > 0 && !canCheckSkills && (
                      <p className={styles.sourceEvidence}>
                        These required skills are not in JobRadar&apos;s skill catalogue yet. Review them below.
                      </p>
                    )}
                    {sourceSkills.length === 0 && rbes.skillsAreEstimated && rbes.strengthen?.length > 0 && (
                      <p className={styles.sourceEvidence}>
                        No skill list was found for this job. Review the estimated skills below.
                      </p>
                    )}
                    {sourceSkills.length === 0 && (!rbes.skillsAreEstimated || !rbes.strengthen?.length) && (
                      <p className={styles.sourceEvidence}>
                        No required skill list was found for this job.
                      </p>
                    )}
                    {/* Rule breakdown: the 4 weighted rule sets */}
                    <div style={{ marginBottom: 18 }}>
                      {canCheckSkills && <RuleBar label="Skills match (50%)" score={rbes.skillScore} />}
                      {!canCheckSkills && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 10 }}>
                          <span style={{ color: '#475569' }}>Skills match (50%)</span>
                          <span style={{ fontWeight: 600, color: '#64748b' }}>Unavailable</span>
                        </div>
                      )}
                      <RuleBar label="Location (20%)" score={rbes.locationScore} />
                      <RuleBar label="Salary fit (15%)" score={rbes.salaryScore} />
                      <RuleBar label="Work-type (15%)" score={rbes.workTypeScore} />
                    </div>

                    {/* Matched skills */}
                    {rbes.matched?.length > 0 && (
                      <div className={styles.skillGroup}>
                        <div className={styles.skillGroupTitle}>
                          <CheckCircle2 size={15} className={styles.iconGreen} />
                          Matched Skills ({rbes.matched.length})
                        </div>
                        <div className={styles.skillPills}>
                          {rbes.matched.map((s) => (
                            <span key={s.skill_id} className={styles.skillPillGreen}>+ {s.skill_name}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Missing mandatory skills */}
                    {rbes.missing?.length > 0 && (
                      <div className={styles.skillGroup}>
                        <div className={styles.skillGroupTitle}>
                          <XCircle size={15} className={styles.iconRed} />
                          Missing Skills ({rbes.missing.length})
                        </div>
                        <div className={styles.skillPills}>
                          {rbes.missing.map((s) => (
                            <span key={s.skill_id} className={styles.skillPillRed}>✕ {s.skill_name}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Estimated fallback skills when the source lists none */}
                    {rbes.strengthen?.length > 0 && (
                      <div className={styles.skillGroup}>
                        <div className={styles.skillGroupTitle}>
                          <AlertTriangle size={15} className={styles.iconAmber} />
                          Estimated Skills ({rbes.strengthen.length})
                        </div>
                        <div className={styles.skillPills}>
                          {rbes.strengthen.map((s) => (
                            <span key={s.skill_id} className={styles.skillPillAmber}>{s.skill_name}</span>
                          ))}
                        </div>
                        {rbes.skillsAreEstimated && (
                          <p className={styles.estimatedSkillsNote}>
                            The original listing did not provide skills, so JobRadar estimated these from the job role.
                          </p>
                        )}
                      </div>
                    )}

                    {rbes.matched?.length === 0 && rbes.missing?.length === 0 && rbes.strengthen?.length === 0 && (
                      <p className={styles.scrapedNote}>
                        This job has no tagged skills yet, so the score is based on location,
                        salary and work-type only.
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Skills preserved exactly from the external listing */}
              {unmappedSourceSkills.length > 0 && (
                <div className={styles.card}>
                  <div className={styles.sectionTitle}>
                    <ListChecks size={18} className={styles.iconPurple} /> Other required skills
                  </div>
                  <p className={styles.sourceSkillsSource}>
                    These skills are not in JobRadar&apos;s skill catalogue yet.
                  </p>
                  <div className={styles.sourceSkills}>
                    <div className={styles.skillPills}>
                      {unmappedSourceSkills.map((skill) => (
                        <span
                          key={skill.raw_skill_id}
                          className={styles.sourceSkillRaw}
                          title="Not in JobRadar's skill catalogue yet"
                        >
                          {skill.skill_name}
                        </span>
                      ))}
                    </div>
                    <p className={styles.sourceSkillsNote}>
                      Review these skills before applying. They do not affect the skill match percentage.
                    </p>
                  </div>
                </div>
              )}

              {/* Recommended courses (only if data exists) */}
              {!rbesLoading && rbes?.courses?.length > 0 && (
                <div className={styles.card}>
                  <div className={styles.sectionTitle}>
                    <BookOpen size={18} className={styles.iconAmber} /> Recommended Courses
                  </div>
                  <div className={styles.courseGrid}>
                    {rbes.courses.map((c) => (
                      <div key={c.rec_id} className={styles.courseCard}>
                        <div className={styles.courseGap}>FOR {c.skill_name?.toUpperCase()}</div>
                        <div className={styles.courseTitle}>{c.title}</div>
                        <div className={styles.coursePlatform}>Platform: {c.platform}</div>
                        <a href={c.link} className={styles.courseBtn}>View Course <ChevronRight size={13} /></a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN */}
            <div className={styles.rightCol}>
              <div className={styles.card}>
                <div className={styles.sectionTitle}><Building2 size={17} /> Company Info</div>
                <div className={styles.infoRow}>
                  <span className={styles.infoLabel}>COMPANY</span>
                  <span>{job.company_name}</span>
                </div>
                <div className={styles.infoRow}>
                  <span className={styles.infoLabel}>LOCATION</span>
                  <span>{job.location || '—'}</span>
                </div>
                <div className={styles.infoRow}>
                  <span className={styles.infoLabel}>SOURCE</span>
                  <span className={styles.empRow}><Users size={13} /> {job.source_name || 'External source'}</span>
                </div>
              </div>

              {job.source_url && (
                <div className={styles.card}>
                  <div className={styles.sectionTitle}>External Listing</div>
                  <p className={styles.scrapedNote}>
                    This job was found on {job.source_name}. Apply directly on their site.
                  </p>
                  <a
                    href={job.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.applyBtn}
                    style={{ display: 'flex', justifyContent: 'center' }}
                  >
                    View on {job.source_name} <ExternalLink size={14} />
                  </a>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
