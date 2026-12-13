import { MapPin, Briefcase, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import styles from './JobListCard.module.css';

function matchColors(score) {
  if (score >= 75) return { bg: '#DCF5EA', fg: '#3D9C6E' };
  if (score >= 60) return { bg: '#FEF3C7', fg: '#B45309' };
  return { bg: '#FEE2E2', fg: '#B91C1C' };
}

export default function JobListCard({ job, matchScore = null }) {
  const navigate = useNavigate();
  const {
    job_id, title, company_name, location, work_type, employment_type,
    salary_min, salary_max,
    source_name, source_url,
  } = job;

  const salaryText = salary_min && salary_max
    ? `RM ${salary_min.toLocaleString()} - RM ${salary_max.toLocaleString()}`
    : salary_min
    ? `From RM ${salary_min.toLocaleString()}`
    : 'Salary not stated';

  const showMatch = matchScore !== null && matchScore !== undefined;
  const mc = showMatch ? matchColors(matchScore) : null;

  return (
    <div className={styles.card} onClick={() => navigate(`/jobs/${job_id}`)} role="button" tabIndex={0}>

      <div className={styles.headerRow}>
        <div>
          <div className={styles.title}>{title}</div>
          <div className={styles.company}>{company_name}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
          {showMatch && (
            <span
              style={{
                fontSize: '0.9rem', fontWeight: 800, color: mc.fg, background: mc.bg,
                padding: '5px 12px', borderRadius: 999, whiteSpace: 'nowrap',
              }}
            >
              {matchScore}% match
            </span>
          )}
          <span className={styles.sourceBadge}>via {source_name}</span>
        </div>
      </div>

      <div className={styles.metaRow}>
        {location && (
          <span className={styles.metaItem}><MapPin size={14} /> {location}</span>
        )}
        <span className={styles.metaItem}><Briefcase size={14} /> {employment_type}</span>
        <span className={styles.tag}>{work_type}</span>
      </div>

      <div className={styles.footerRow}>
        <span className={styles.salary}>{salaryText}</span>
        {source_url && (
          <a href={source_url} target="_blank" rel="noopener noreferrer"
            className={styles.viewBtn} onClick={(e) => e.stopPropagation()}>
            View original <ExternalLink size={13} />
          </a>
        )}
      </div>
    </div>
  );
}
