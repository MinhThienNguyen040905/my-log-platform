'use client';

import type { ReactNode } from 'react';

/** Thanh kéo một chỉ số của bài. `null` là chưa chọn: núm mờ ở giữa, không có số nào được lưu. */
export function MetricSlider({ label, icon, value, min, max, suffix, accent, onChange, clearable }: {
  label: string; icon: ReactNode; value: number | null; min: number; max: number; suffix: string; accent: string;
  onChange: (value: number | null) => void;
  /** Máy chủ chỉ đổi chứ chưa xóa được chỉ số đã lưu, nên chỉ cho bỏ khi chưa lưu. */
  clearable: boolean;
}) {
  return (
    <div className="font-space text-xs font-bold">
      <div className="mb-1 flex items-center justify-between">
        <span className="inline-flex items-center gap-1">{icon}{label}</span>
        <span className="inline-flex items-center gap-2">
          {value !== null && clearable && (
            <button type="button" onClick={() => onChange(null)} aria-label={`Bỏ chọn ${label}`}
              className="underline hover:text-gray-600 focus-visible:outline-2 focus-visible:outline-black">Bỏ</button>
          )}
          <span className={value === null ? 'text-gray-600' : ''}>{value === null ? 'Chưa chọn' : `${value}${suffix}`}</span>
        </span>
      </div>
      <input
        aria-label={label}
        aria-valuetext={value === null ? 'Chưa chọn' : `${value}${suffix}`}
        type="range" min={min} max={max} step="0.5"
        value={value ?? (min + max) / 2}
        onChange={(event) => onChange(parseFloat(event.target.value))}
        // Bấm đúng chỗ núm đang đứng thì trình duyệt không báo thay đổi, nhưng đó vẫn là một lựa chọn.
        onPointerUp={(event) => { if (value === null) onChange(parseFloat(event.currentTarget.value)); }}
        className={`w-full cursor-pointer ${accent} ${value === null ? 'opacity-50' : ''}`}
      />
    </div>
  );
}
