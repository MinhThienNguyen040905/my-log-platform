'use client';

import type { ReactNode } from 'react';
import styles from './DashboardView.module.css';
import { useTranslation } from 'react-i18next';
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import type { MetricTrend } from '../utils/metric-trend';

type Props = {
  tone: 'mood' | 'stress' | 'energy' | 'sleep';
  label: string; value: string | null; unit: string; icon: ReactNode; iconTone: string;
  trend: MetricTrend; formatPrevious: (value: number) => string;
};

/** One of the four hero numbers, with the change against the previous 30 days (colour says good or not). */
export function MetricCard({ tone: cardTone, label, value, unit, icon, iconTone, trend, formatPrevious }: Props) {
  const { t } = useTranslation();
  const Arrow = trend.direction === 'up' ? ArrowUpRight : trend.direction === 'down' ? ArrowDownRight : ArrowRight;
  const tone = trend.good === null ? 'text-gray-600' : trend.good ? 'text-green-700' : 'text-amber-700';
  return (
    <div className={`${styles.metric} ${styles[cardTone]}`}>
      <div className={styles.metricTop}>
        <span className={`${styles.metricLabel} font-space`}>{label}</span>
        <div aria-hidden="true" className={`${styles.metricIcon} ${iconTone}`}>{icon}</div>
      </div>
      <div className="min-w-0">
        <span className={`${styles.metricValue} font-space`}>
          {value ?? '—'}{value !== null && <span className={styles.metricUnit}>{unit}</span>}
        </span>
        <span className={`mt-0.5 flex items-center gap-1 font-sans text-xs leading-tight ${tone}`}>
          {trend.direction && <Arrow className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
          {trend.direction === null
            ? t('dashboard.noComparison')
            : trend.direction === 'same'
              ? t('dashboard.sameAsPrevious')
              : t('dashboard.vsPrevious', { value: formatPrevious(trend.previous as number) })}
        </span>
      </div>
    </div>
  );
}
