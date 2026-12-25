import styles from '../styles/admin.module.css';

/** Card shown in place of /admin while this session may not use admin permissions (UC-32). */
export function AdminMfaScreen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div data-theme="paper" className={`${styles.shell} ${styles.gate}`}>
      <section className={`${styles.panel} ${styles.gateCard}`} aria-labelledby="admin-mfa-title">
        <h1 id="admin-mfa-title" className="font-hand">{title}</h1>
        {children}
      </section>
    </div>
  );
}
