import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, CheckCircle2, Eye, Flame, Sparkles, ArrowRight, Loader2, SearchX } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import StatCard from '../components/StatCard';
import JobMatchCard from '../components/JobMatchCard';
import { getMe, getToken, logout, getRecommendations, getSavedJobs } from '../api/auth';
import styles from './Dashboard.module.css';

function jobToTags(job) {
  const tags = [];
  if (job.work_type) tags.push(job.work_type);
  if (job.employment_type) tags.push(job.employment_type);
  if (job.salary_min) tags.push(`RM ${Number(job.salary_min).toLocaleString()}`);
  return tags;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const [matches, setMatches] = useState([]);
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchCount, setMatchCount] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [appliedCount, setAppliedCount] = useState(0);

  useEffect(() => {
    const token = getToken();
    getMe(token)
      .then((data) => setUser(data.user))
      .catch(() => { logout(); navigate('/login'); })
      .finally(() => setLoading(false));
  }, [navigate]);

  useEffect(() => {
    const token = getToken();
    // full ranked list: grid shows the top 6, stat counts all good matches
    getRecommendations(token, { limit: 500 })
      .then((data) => {
        const ranked = data.jobs || [];
        setMatches(ranked.slice(0, 6));
        setMatchCount(ranked.filter((j) => (j.matchScore ?? 0) >= 60).length);
      })
      .catch(() => setMatches([]))
      .finally(() => setMatchesLoading(false));
    // saved-jobs counts for the stat cards
    getSavedJobs(token)
      .then((data) => {
        const saved = data.jobs || [];
        setSavedCount(saved.length);
        setAppliedCount(saved.filter((j) => j.applied).length);
      })
      .catch(() => {});
  }, []);

  const firstName = user?.full_name?.split(' ')[0] || 'there';

  const stats = [
    { icon: Bookmark, value: savedCount, label: 'Saved Jobs', tone: 'amber' },
    { icon: CheckCircle2, value: appliedCount, label: 'Applied', tone: 'green' },
    { icon: Eye, value: matchCount, label: 'Job Matches', tone: 'blue' },
  ];

  return (
    <div className={styles.page}>
      <Sidebar userName={user?.full_name || '...'} profileCompletion={user?.profile_completion ?? 0} />

      <main className={styles.main}>
        <section className={styles.banner}>
          <div>
            <h1 className={styles.bannerTitle}>
              {loading ? 'Welcome back! 👋' : `Welcome back, ${firstName}! 👋`}
            </h1>
            <p className={styles.bannerSubtitle}>
              {matchesLoading
                ? "Finding your best job matches..."
                : matches.length > 0
                  ? `Your top matches are ranked by fit. Let's get you hired.`
                  : "Set up your skills and preferences to see your matches."}
            </p>
          </div>
          <button className={styles.skillGapsBtn} onClick={() => navigate('/profile')}>
            <Sparkles size={16} /> My profile
          </button>
        </section>

        <section className={styles.statsRow}>
          {stats.map((s) => <StatCard key={s.label} {...s} />)}
        </section>

        <section className={styles.matchesSection}>
          <div className={styles.matchesHeader}>
            <h2 className={styles.matchesTitle}>
              <Flame size={18} className={styles.flameIcon} /> Recommended Matches
            </h2>
            <button className={styles.viewAllBtn} onClick={() => navigate('/jobs')}>
              View all jobs <ArrowRight size={15} />
            </button>
          </div>

          {matchesLoading && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#64748b', padding: '20px 0' }}>
              <Loader2 size={22} className={styles.spin || ''} style={{ animation: 'spin 1s linear infinite' }} />
              <span>Ranking jobs by how well they match you...</span>
            </div>
          )}

          {!matchesLoading && matches.length === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, color: '#64748b', padding: '30px 0' }}>
              <SearchX size={26} />
              <p>No matches yet. Add your skills and preferences in your profile.</p>
              <button className={styles.viewAllBtn} onClick={() => navigate('/profile')}>
                Go to profile <ArrowRight size={15} />
              </button>
            </div>
          )}

          {!matchesLoading && matches.length > 0 && (
            <div className={styles.matchesGrid}>
              {matches.map((job) => (
                <div
                  key={job.job_id}
                  onClick={() => navigate(`/jobs/${job.job_id}`)}
                  style={{ cursor: 'pointer' }}
                >
                  <JobMatchCard
                    title={job.title}
                    company={job.company_name}
                    tags={jobToTags(job)}
                    match={job.matchScore}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}