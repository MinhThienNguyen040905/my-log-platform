/**
 * Emoji chèn vào bài như ký tự thường trong `text` (spec UC-08 mục 7): không cần node hay contract mới.
 * Bộ chọn lọc gọn, hợp với nhật ký; không có emoji gắn với tự hại hay bạo lực.
 */
export const EMOJI_GROUPS = [
  { id: 'feel', label: 'Cảm xúc', items: ['😊', '😄', '🥰', '😌', '🙂', '😐', '😕', '😔', '😢', '😭', '😤', '😠', '😴', '🥱', '😮‍💨', '🤗', '🥹', '😅', '🤔', '😳', '💪', '🙏', '❤️', '💔'] },
  { id: 'nature', label: 'Trời', items: ['☀️', '🌤️', '⛅', '🌧️', '⛈️', '🌈', '❄️', '🌙', '⭐', '🌸', '🌻', '🍀', '🌿', '🍂', '🌊', '🔥'] },
  { id: 'food', label: 'Ăn uống', items: ['☕', '🍵', '🧋', '🍜', '🍚', '🍞', '🥗', '🍎', '🍰', '🍫', '🍕', '🥤'] },
  { id: 'activity', label: 'Hoạt động', items: ['📚', '✍️', '💻', '🏃', '🧘', '🚶', '🎧', '🎮', '🎬', '🎨', '🛌', '🛒', '✈️', '🏠', '🏫', '💼'] },
  { id: 'symbol', label: 'Ký hiệu', items: ['✨', '🎉', '✅', '❗', '❓', '💡', '📌', '🎯', '🔔', '💬', '🫶', '👍'] },
] as const;

export type EmojiGroupId = (typeof EMOJI_GROUPS)[number]['id'];
