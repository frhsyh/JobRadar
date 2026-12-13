import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, ExternalLink, Trophy, Check, X } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import { getMe, getToken, logout, getComparison } from '../api/auth';
import styles from './comparePage.module.css';

export default function ComparePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const idsParam = params.get('ids') || '';
  const ids = idsParam.split(',').filter(Boolean);
  const [user, setUser] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(ids.length > 0);

  useEffect(() => {
    const token = getToken();
    getMe(token).then((d) => setUser(d.user)).catch(() => { logout(); navigate('/login'); });
  }, [navigate]);

  useEffect(() => {
    const requestedIds = idsParam.split(',').filter(Boolean);
    if (requestedIds.length === 0) return;
    getComparison(requestedIds, getToken())
      .then((d) => setJobs(d.jobs || []))
      .catch(() => setJobs([]))
      .finally(() => setLoading(false));
  }, [idsParam]);

  const salaryVal = (j) => j.salary_max || j.salary_min || 0;
  const salaryText = (j) =>
    j.salary_min && j.salary_max ? `RM ${j.salary_min.toLocaleString()} - ${j.salary_max.toLocaleString()}`
    : j.salary_min ? `From RM ${j.salary_min.toLocaleString()}`
    : '—';

  // index of the job that wins a numeric attribute (max). Returns -1 if all equal/zero.
  const winnerIdx = (fn) => {
    const vals = jobs.map(fn);
    const max = Math.max(...vals);
    if (max <= 0) return -1;
    if (vals.filter((v) => v === max).length > 1) return -1; // tie -> no highlight
    return vals.indexOf(max);
  };

  const bestOverall = jobs.length ? winnerIdx((j) => j.matchScore ?? 0) : -1;

  const scoreRows = [
    { label: 'Overall match', fn: (j) => j.matchScore, suffix: '%', highlight: true, big: true },
  ];

  return (
    <div className={styles.page}>
      <Sidebar userName={user?.full_name || '...'} profileCompletion={user?.profile_completion ?? 0} />

      <main className={styles.main}>
        <button className={styles.backBtn} onClick={() => navigate('/saved')}>
          <ArrowLeft size={16} /> Back to Saved Jobs
        </button>

        <h1 className={styles.title}>Compare Jobs</h1>
        <p className={styles.subtitle}>
          Side-by-side across all platforms. The best value in each row is highlighted.
        </p>

        {loading && (
          <div className={styles.center}><Loader2 size={26} className={styles.spin} /><p>Building comparison...</p></div>
        )}

        {!loading && jobs.length < 2 && (
          <div className={styles.center}>
            <p>Select at least 2 saved jobs to compare.</p>
            <button className={styles.backLink} onClick={() => navigate('/saved')}>Go to Saved Jobs</button>
          </div>
        )}

        {!loading && jobs.length >= 2 && (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.attrHead}></th>
                  {jobs.map((j, i) => (
                    <th key={j.job_id} className={styles.jobHead}>
                      {i === bestOverall && bestOverall !== -1 && (
                        <div className={styles.bestBadge}><Trophy size={13} /> Best match</div>
                      )}
                      <div className={styles.jobTitle}>{j.title}</div>
                      <div className={styles.jobCompany}>{j.company_name}</div>
                      <span className={styles.sourceBadge}>via {j.source_name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scoreRows.map((row) => {
                  const win = row.highlight ? winnerIdx((j) => row.fn(j) ?? 0) : -1;
                  return (
                    <tr key={row.label}>
                      <td className={styles.attr}>{row.label}</td>
                      {jobs.map((j, i) => {
                        const v = row.fn(j);
                        return (
                          <td key={j.job_id} className={`${styles.cell} ${i === win ? styles.win : ''} ${row.big ? styles.bigCell : ''}`}>
                            {v == null ? '—' : `${v}${row.suffix || ''}`}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                {/* Salary (numeric highlight on max) */}
                <tr>
                  <td className={styles.attr}>Salary</td>
                  {jobs.map((j, i) => {
                    const win = winnerIdx(salaryVal);
                    return <td key={j.job_id} className={`${styles.cell} ${i === win ? styles.win : ''}`}>{salaryText(j)}</td>;
                  })}
                </tr>

                {[
                  { label: 'Location', get: (j) => j.location || '—' },
                  { label: 'Work type', get: (j) => j.work_type || '—' },
                  { label: 'Employment', get: (j) => j.employment_type || '—' },
                ].map((row) => (
                  <tr key={row.label}>
                    <td className={styles.attr}>{row.label}</td>
                    {jobs.map((j) => <td key={j.job_id} className={styles.cell}>{row.get(j)}</td>)}
                  </tr>
                ))}

                {/* Matched skills */}
                <tr>
                  <td className={styles.attr}>Skills you have</td>
                  {jobs.map((j, i) => {
                    const win = winnerIdx((x) => x.matched.length);
                    return (
                      <td key={j.job_id} className={`${styles.cell} ${i === win ? styles.win : ''}`}>
                        {j.matched.length === 0 ? '—' : (
                          <div className={styles.chipWrap}>
                            {j.matched.map((s) => <span key={s} className={styles.chipGreen}><Check size={11} /> {s}</span>)}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>

                {/* Missing skills */}
                <tr>
                  <td className={styles.attr}>Missing skills</td>
                  {jobs.map((j) => (
                    <td key={j.job_id} className={styles.cell}>
                      {j.missing.length === 0 ? '—' : (
                        <div className={styles.chipWrap}>
                          {j.missing.map((s) => <span key={s} className={styles.chipRed}><X size={11} /> {s}</span>)}
                        </div>
                      )}
                    </td>
                  ))}
                </tr>

                {/* Action */}
                <tr>
                  <td className={styles.attr}></td>
                  {jobs.map((j) => (
                    <td key={j.job_id} className={styles.cell}>
                      <button className={styles.viewBtn} onClick={() => navigate(`/jobs/${j.job_id}`)}>View details</button>
                      {j.source_url && (
                        <a href={j.source_url} target="_blank" rel="noopener noreferrer" className={styles.extLink}>
                          Original <ExternalLink size={12} />
                        </a>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
