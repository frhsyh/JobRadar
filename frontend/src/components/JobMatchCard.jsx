import styles from './JobMatchCard.module.css';

export default function JobMatchCard({ title, company, tags, match }) {
  const mc = match >= 75 ? { bg: '#DCF5EA', fg: '#3D9C6E' }
    : match >= 60 ? { bg: '#FEF3C7', fg: '#B45309' }
    : { bg: '#FEE2E2', fg: '#B91C1C' };

  return (
    <div className={styles.card}>
      <div className={styles.headerRow}>
        <div>
          <div className={styles.title}>{title}</div>
          <div className={styles.company}>{company}</div>
        </div>
        <span className={styles.matchBadge} style={{ background: mc.bg, color: mc.fg }}>{match}% match</span>
      </div>

      <div className={styles.tags}>
        {tags.map((tag) => (
          <span key={tag} className={styles.tag}>{tag}</span>
        ))}
      </div>

    </div>
  );
}