import styles from './StepProgress.module.css';

export default function StepProgress({ step, total = 3 }) {
  return (
    <div className={styles.wrap}>
      <div className={styles.barTrack}>
        <div
          className={styles.barFill}
          style={{ width: `${(step / total) * 100}%` }}
        />
      </div>
      <span className={styles.label}>Step {step} of {total}</span>
    </div>
  );
}
