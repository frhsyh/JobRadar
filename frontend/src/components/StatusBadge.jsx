import styles from './StatusBadge.module.css';

const STATUS_STYLES = {
  Applied: 'applied',
  Shortlisted: 'shortlisted',
  Interview: 'interview',
  Rejected: 'rejected',
  Hired: 'hired',
  Scheduled: 'shortlisted',
  Completed: 'hired',
  Cancelled: 'rejected',
};

export default function StatusBadge({ status }) {
  const tone = STATUS_STYLES[status] || 'applied';
  return <span className={`${styles.badge} ${styles[tone]}`}>{status}</span>;
}