import { useState } from 'react';

/** Chỉ giữ trong bộ nhớ của app, không ghi xuống máy; đổi tài khoản thì bỏ. */
let store: { userId: string; values: Map<string, unknown> } = { userId: '', values: new Map() };

/** Sau "Bắt đầu lại": bỏ thư và điều đang ghi dở. */
export function clearKeepsakeDrafts() { store = { userId: '', values: new Map() }; }

/**
 * Bản nháp sống qua việc đóng pop-up, đổi ngăn hoặc rời Hộp lưu giữ, để chạm nhầm ra ngoài không mất lá thư đang viết.
 * Mất khi tắt hẳn app. Truyền `null` để xóa.
 */
export function useDraft<T>(userId: string, key: string): [T | null, (value: T | null) => void] {
  const [value, setValue] = useState<T | null>(() => (store.userId === userId ? (store.values.get(key) as T | undefined) ?? null : null));
  return [value, (next) => {
    if (store.userId !== userId) store = { userId, values: new Map() };
    if (next === null) store.values.delete(key); else store.values.set(key, next);
    setValue(next);
  }];
}
