import type { Usage } from '../api/types';
import { formatCount, formatPercent, formatUsd } from '../utils/usage-format';
import styles from '../styles/admin.module.css';

export function UsageTotals({ usage }: { usage: Usage }) {
  const items = [
    ['Request', formatCount(usage.requests)],
    ['Lỗi máy chủ', formatPercent(usage.serverErrors, usage.requests)],
    ['Bị giới hạn (429)', formatCount(usage.rateLimited)],
    ['Lượt AI', formatCount(usage.aiCalls)],
    ['Token', formatCount(usage.tokens)],
    ['Chi phí ước tính', formatUsd(usage.estimatedCostUsd)],
  ];
  return (
    <dl className={styles.metrics}>
      {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}
