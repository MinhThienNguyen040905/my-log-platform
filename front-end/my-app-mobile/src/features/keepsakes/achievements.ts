/** Tên và lời ghi nhận, giống web. Mã mới hơn mà app chưa biết thì không hiện. */
export const ACHIEVEMENTS: Record<string, { name: string; text: string }> = {
  FIRST_ENTRY: { name: 'Trang đầu tiên', text: 'Bạn đã viết bài đầu tiên.' },
  FIRST_CHECKIN: { name: 'Lần check-in đầu tiên', text: 'Bạn đã dừng lại để hỏi thăm chính mình.' },
  FIRST_LETTER: { name: 'Lá thư đầu tiên', text: 'Bạn đã viết cho mình của sau này.' },
  DAYS_7: { name: '7 ngày viết', text: 'Bảy ngày bạn đã ngồi xuống viết.' },
  DAYS_30: { name: '30 ngày viết', text: 'Ba mươi ngày bạn đã dành cho trang viết.' },
  DAYS_100: { name: '100 ngày viết', text: 'Một trăm ngày bạn đã viết.' },
  DAYS_365: { name: '365 ngày viết', text: 'Số ngày bạn viết đã bằng cả một năm.' },
  CAME_BACK: { name: 'Quay lại', text: 'Bạn nghỉ một thời gian rồi viết tiếp.' },
  GOAL_DONE: { name: 'Trọn một mục tiêu', text: 'Bạn đã hoàn thành một mục tiêu của mình.' },
  HABIT_10: { name: '10 lần giữ thói quen', text: 'Mười lần bạn đã làm điều mình định làm.' },
  HABIT_50: { name: '50 lần giữ thói quen', text: 'Năm mươi lần bạn đã làm điều mình định làm.' },
  WINS_5: { name: '5 tiến bộ nhỏ', text: 'Bạn đã ghi lại năm việc mình làm được.' },
  WINS_20: { name: '20 tiến bộ nhỏ', text: 'Bạn đã ghi lại hai mươi việc mình làm được.' },
};

/** Một lời báo cho cả lượt, không báo từng cái; lần mở đầu tiên (mọi thứ đều mới) có câu riêng. */
export function announcement(newlyEarned: string[], earned: { code: string }[]): string | null {
  const news = newlyEarned.filter((code) => code in ACHIEVEMENTS);
  const known = earned.filter((item) => item.code in ACHIEVEMENTS);
  if (!news.length) return null;
  if (news.length === 1) return `Bạn vừa có thêm một huy chương: ${ACHIEVEMENTS[news[0]].name}.`;
  return news.length === known.length
    ? 'Đây là những gì bạn đã làm được từ trước đến nay. Cảm ơn bạn đã dành thời gian cho mình.'
    : `Bạn vừa có thêm ${news.length} huy chương.`;
}
