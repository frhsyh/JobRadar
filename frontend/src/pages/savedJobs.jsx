import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, BookmarkX, Check, Trash2, ExternalLink, GitCompare } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import { getMe, getToken, logout, getSavedJobs, unsaveJob, setApplied } from '../api/auth';
import styles from './Applications.module.css';

const TABS = ['All', 'Not Applied', 'Applied'];

export default function SavedJobs() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('All');
  const [selected, setSelected] = useState([]);

  useEffect(() => {
    const token = getToken();
    getMe(token)
      .then((data) => setUser(data.user))
      .catch(() => { logout(); navigate('/login'); });
  }, [navigate]);

  useEffect(() => {
    getSavedJobs(getToken())
      .then((data) => setJobs(data.jobs || []))
      .catch(() => setJobs([]))
      .finally(() => setLoading(false));
  }, []);

  const appliedCount = jobs.filter((j) => j.applied).length;

  const filtered =
    activeTab === 'Applied' ? jobs.filter((j) => j.applied)
    : activeTab === 'Not Applied' ? jobs.filter((j) => !j.applied)
    : jobs;

  const salaryText = (j) =>
    j.salary_min && j.salary_max ? `RM ${j.salary_min.toLocaleString()} - ${j.salary_max.toLocaleString()}`
    : j.salary_min ? `From RM ${j.salary_min.toLocaleString()}`
    : 'Salary not stated';

  const toggleApplied = async (job) => {
    const next = !job.applied;
    const previousAppliedAt = job.applied_at;
    setJobs((prev) => prev.map((j) => j.job_id === job.job_id
      ? { ...j, applied: next, applied_at: next ? new Date().toISOString() : null }
      : j));
    try {
      const result = await setApplied(job.job_id, next, getToken());
      setJobs((prev) => prev.map((j) => j.job_id === job.job_id
        ? { ...j, applied: result.applied, applied_at: result.applied_at }
        : j));
    }
    catch {
      setJobs((prev) => prev.map((j) => j.job_id === job.job_id
        ? { ...j, applied: !next, applied_at: previousAppliedAt }
        : j));
    }
  };

  const toggleSelect = (jobId) => {
    setSelected((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId)
      : prev.length >= 4 ? prev            // cap at 4
      : [...prev, jobId]
    );
  };

  const remove = async (jobId) => {
    setJobs((prev) => prev.filter((j) => j.job_id !== jobId));
    try { await unsaveJob(jobId, getToken()); } catch { /* ignore */ }
  };

  const stats = [
    { label: 'SAVED', value: jobs.length, color: 'blue' },
    { label: 'APPLIED', value: appliedCount, color: 'green' },
    { label: 'NOT APPLIED', value: jobs.length - appliedCount, color: 'amber' },
  ];

  return (
    <div className={styles.page}>
      <Sidebar userName={user?.full_name || '...'} profileCompletion={user?.profile_completion ?? 0} />

      <main className={styles.main}>
        <section className={styles.header}>
          <h1 className={styles.title}>Saved Jobs</h1>
          <p className={styles.subtitle}>
            Jobs you've bookmarked from across all platforms. Mark ones you've applied to so you can track them yourself.
          </p>
        </section>

        <div className={styles.statsRow}>
          {stats.map((s) => (
            <div key={s.label} className={styles.statCard}>
              <div className={`${styles.statValue} ${styles[s.color]}`}>{s.value}</div>
              <div className={styles.statLabel}>{s.label}</div>
            </div>
          ))}
        </div>

        <div className={styles.tableSection}>
          {selected.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', margin: '0 0 4px', background: '#F1ECFB', borderRadius: 10 }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#4c1d95' }}>
                {selected.length} selected {selected.length < 2 ? '(pick at least 2)' : ''}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setSelected([])} style={{ background: 'none', border: 'none', color: '#6b7280', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}>Clear</button>
                <button
                  disabled={selected.length < 2}
                  onClick={() => navigate(`/compare?ids=${selected.join(',')}`)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: selected.length < 2 ? '#c4b5fd' : 'var(--color-primary, #6D28D9)', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: 8, fontWeight: 700, fontSize: '0.82rem', cursor: selected.length < 2 ? 'not-allowed' : 'pointer' }}
                >
                  <GitCompare size={15} /> Compare
                </button>
              </div>
            </div>
          )}

          <div className={styles.tabs}>
            {TABS.map((tab) => {
              const count = tab === 'All' ? jobs.length : tab === 'Applied' ? appliedCount : jobs.length - appliedCount;
              return (
                <button
                  key={tab}
                  className={`${styles.tab} ${activeTab === tab ? styles.tabActive : ''}`}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab} {count > 0 && `(${count})`}
                </button>
              );
            })}
          </div>

          {loading && (
            <div className={styles.emptyState}>
              <Loader2 size={24} className={styles.spin} />
              <p>Loading saved jobs...</p>
            </div>
          )}

          {!loading && filtered.length === 0 && (
            <div className={styles.emptyState}>
              <BookmarkX size={24} />
              <p>{activeTab === 'All' ? "You haven't saved any jobs yet." : `No ${activeTab.toLowerCase()} jobs.`}</p>
              {activeTab === 'All' && (
                <button className={styles.browseBtn} onClick={() => navigate('/jobs')}>Browse Jobs</button>
              )}
            </div>
          )}

          {!loading && filtered.length > 0 && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th style={{ width: 36 }}></th>
                  <th>JOB DETAILS</th>
                  <th>SOURCE</th>
                  <th>SALARY</th>
                  <th>APPLIED?</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((job) => (
                  <tr key={job.job_id} className={styles.tableRow} onClick={() => navigate(`/jobs/${job.job_id}`)}>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.includes(job.job_id)}
                        onChange={() => toggleSelect(job.job_id)}
                        style={{ width: 16, height: 16, cursor: 'pointer', accentColor: '#6D28D9' }}
                      />
                    </td>
                    <td>
                      <div className={styles.jobTitle}>{job.title}</div>
                      <div className={styles.jobMeta}>
                        {job.company_name}{job.location ? ` • ${job.location}` : ''}
                        {' • saved '}
                        {new Date(job.saved_at).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' })}
                      </div>
                    </td>
                    <td>
                      <span className={styles.nextStep}>{job.source_name}</span>
                    </td>
                    <td><span className={styles.jobMeta}>{salaryText(job)}</span></td>
                    <td>
                      {job.applied ? (
                        <button
                          onClick={(e) => { e.stopPropagation(); toggleApplied(job); }}
                          title="Click to unmark"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            background: '#DCF5EA', color: '#2f855a', border: '1.5px solid #86e0b8',
                            padding: '7px 14px', borderRadius: 8, fontWeight: 600,
                            fontSize: '0.8rem', cursor: 'pointer',
                          }}
                        >
                          <Check size={14} /> Applied
                        </button>
                      ) : (
                        <button
                          onClick={(e) => { e.stopPropagation(); toggleApplied(job); }}
                          title="Mark as applied"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            background: 'var(--color-primary, #6D28D9)', color: '#fff', border: 'none',
                            padding: '7px 14px', borderRadius: 8, fontWeight: 600,
                            fontSize: '0.8rem', cursor: 'pointer',
                          }}
                        >
                          <Check size={14} /> Mark as applied
                        </button>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 8 }}>
                        {job.source_url && (
                          <a
                            href={job.source_url} target="_blank" rel="noopener noreferrer"
                            className={styles.viewBtn}
                            onClick={(e) => e.stopPropagation()}
                            title="Open original listing"
                          >
                            <ExternalLink size={13} />
                          </a>
                        )}
                        <button
                          className={styles.viewBtn}
                          onClick={(e) => { e.stopPropagation(); remove(job.job_id); }}
                          title="Remove from saved"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
}
