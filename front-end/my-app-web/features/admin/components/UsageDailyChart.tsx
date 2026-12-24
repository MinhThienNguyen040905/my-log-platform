'use client';

import { useState } from 'react';
import type { DailyUsage } from '../api/types';
import { formatCount, formatDay, formatUsd } from '../utils/usage-format';
import styles from '../styles/admin.module.css';

const METRICS = {
  requests: { label: 'Request', format: formatCount },
  aiCalls: { label: 'Lượt AI', format: formatCount },
  estimatedCostUsd: { label: 'Chi phí', format: formatUsd },
} as const;
type Metric = keyof typeof METRICS;

/** One metric per day as bars, with a tooltip per bar and the same numbers in a table. */
export function UsageDailyChart({ daily }: { daily: DailyUsage[] }) {
  const [metric, setMetric] = useState<Metric>('requests');
  const { label, format } = METRICS[metric];
  const top = Math.max(...daily.map((day) => day[metric]));
  // Seven day labels at most, always including the latest day.
  const labelEvery = Math.ceil(daily.length / 7);

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h2>{label} theo ngày</h2>
        <div className={`${styles.segments} ${styles.onPaper}`} role="group" aria-label="Chỉ số">
          {(Object.keys(METRICS) as Metric[]).map((key) => (
            <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>{METRICS[key].label}</button>
          ))}
        </div>
      </div>
      {top === 0 ? <p className={`${styles.pad} ${styles.note}`}>Chưa có số liệu trong khoảng này.</p> : (
        <div className={styles.chart}>
          <span className={styles.chartTop}>{format(top)}</span>
          <ol className={styles.bars}>
            {daily.map((day, index) => (
              <li key={day.date} tabIndex={0} aria-label={`${formatDay(day.date)}: ${format(day[metric])}`}>
                <span className={styles.barArea}>
                  <span className={styles.bar} style={{ height: `${(day[metric] / top) * 100}%` }} />
                </span>
                <span className={styles.barLabel}>{(daily.length - 1 - index) % labelEvery === 0 && formatDay(day.date)}</span>
                <span className={styles.tip} aria-hidden="true">{formatDay(day.date)}: {format(day[metric])}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <details className={styles.tableDetails}>
        <summary>Xem dạng bảng</summary>
        <table className={styles.table}>
          <thead><tr><th>Ngày</th>{Object.values(METRICS).map((item) => <th key={item.label} className={styles.end}>{item.label}</th>)}</tr></thead>
          <tbody>
            {daily.map((day) => (
              <tr key={day.date}>
                <td data-label="Ngày">{formatDay(day.date)}</td>
                {(Object.keys(METRICS) as Metric[]).map((key) => (
                  <td key={key} data-label={METRICS[key].label} className={styles.end}>{METRICS[key].format(day[key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
