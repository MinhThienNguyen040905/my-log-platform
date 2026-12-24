import type { StatusLevel, SystemStatus } from '../api/types';
import { formatCount, formatPercent, formatWait } from '../utils/usage-format';
import styles from '../styles/admin.module.css';

const LEVELS: Record<StatusLevel, { label: string; tone: string }> = {
  OK: { label: 'Bình thường', tone: styles.good },
  ATTENTION: { label: 'Cần chú ý', tone: styles.wait },
  PROBLEM: { label: 'Có sự cố', tone: styles.bad },
  NOT_CONFIGURED: { label: 'Chưa đặt', tone: '' },
};
const LevelTag = ({ level }: { level: StatusLevel }) => (
  <span className={`${styles.tag} ${LEVELS[level].tone}`}>{LEVELS[level].label}</span>
);

/** The four checks of UC-31 §5; the backend decides the levels. */
export function AdminSystemStatus({ status }: { status: SystemStatus | null }) {
  const rows = status ? describe(status) : [];
  const worst = (['PROBLEM', 'ATTENTION', 'OK'] as const).find((level) => rows.some((row) => row.level === level)) ?? 'OK';
  return (
    <section className={styles.panel} aria-label="Tình trạng hệ thống">
      <div className={styles.panelHead}>
        <h2>Tình trạng hệ thống</h2>
        {status && <LevelTag level={worst} />}
      </div>
      {!status && <p className={`${styles.pad} ${styles.note}`}>Đang kiểm tra...</p>}
      <ul className={styles.status}>
        {rows.map((row) => (
          <li key={row.name}>
            <b>{row.name}</b>
            <span>{row.text}</span>
            <LevelTag level={row.level} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function describe({ ai, queue, aiLimit, api }: SystemStatus): { name: string; text: string; level: StatusLevel }[] {
  const resets = new Date(aiLimit.resetsAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  return [
    { name: 'Dịch vụ AI', level: ai.level,
      text: ai.failedCalls === 0 ? 'Không có lỗi trong 1 giờ qua' : `${formatCount(ai.failedCalls)} lần lỗi trong 1 giờ qua` },
    { name: 'Hàng đợi', level: queue.level,
      text: queue.waiting === 0 ? 'Không có việc nào đang chờ' : `${formatCount(queue.waiting)} việc đang chờ, lâu nhất ${formatWait(queue.oldestWaitSeconds)}` },
    { name: 'Hạn mức AI hôm nay', level: aiLimit.level,
      text: aiLimit.limitTokens === 0
        ? `Đã dùng ${formatCount(aiLimit.usedTokens)} token, chưa đặt mốc cảnh báo`
        : `Đã dùng ${formatPercent(aiLimit.usedTokens, aiLimit.limitTokens)} mốc cảnh báo, đặt lại lúc ${resets}` },
    { name: 'Lỗi API hôm nay', level: api.level,
      text: api.requests === 0 ? 'Chưa có request nào' : `${formatPercent(api.serverErrors, api.requests)} trong ${formatCount(api.requests)} request` },
  ];
}
