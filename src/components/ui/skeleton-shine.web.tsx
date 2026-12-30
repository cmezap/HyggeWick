import styles from './skeleton-shine.module.css';

export function SkeletonShine() {
  return <div aria-hidden="true" className={styles.shine} />;
}
