/** Phép tính của Chơi dịu (UC-34), tách riêng để dùng được ở cả hai luồng và kiểm thử được. */
export type Bubble = {
  id: number; x: number; radius: number; color: string; phase: number;
  /** Điểm ảnh mỗi giây; quãng đã đi tính từ mép dưới; thời điểm bắt đầu trên đồng hồ của trò (ms). */
  speed: number; offset: number; born: number;
};
const COLORS = ['#C9B6E4', '#A9CFD8', '#CFE0A6', '#F0C9B4', '#B5C4EA'];
/** Tầm chạm rộng thêm quanh bong bóng, cho vừa ngón tay. */
const REACH = 8;

export const bubbleCount = (width: number, height: number) => Math.max(9, Math.min(24, Math.floor((width * height) / 11000)));

export function newBubble(id: number, width: number, born: number, offset: number, random: () => number = Math.random): Bubble {
  const radius = 20 + random() * 26;
  return {
    id, radius, born, offset, x: radius + random() * Math.max(0, width - 2 * radius),
    color: COLORS[Math.floor(random() * COLORS.length)], phase: random() * 7, speed: 10 + random() * 12,
  };
}

/** Tâm bong bóng tại một thời điểm: trôi lên, lắc nhẹ, ra khỏi mép trên thì vào lại từ dưới. */
export function bubblePlace(bubble: Bubble, time: number, height: number, still: boolean) {
  'worklet';
  const seconds = still ? 0 : (time - bubble.born) / 1000;
  const travelled = (bubble.offset + bubble.speed * seconds) % (height + 2 * bubble.radius);
  return {
    x: bubble.x + (still ? 0 : Math.sin(bubble.phase + seconds * 0.48) * 10),
    y: height + bubble.radius - travelled,
  };
}

/** Bong bóng nằm trên cùng tại điểm chạm. */
export function bubbleAt(bubbles: Bubble[], x: number, y: number, time: number, height: number, still: boolean) {
  return bubbles.findLast((bubble) => {
    const place = bubblePlace(bubble, time, height, still);
    return Math.hypot(place.x - x, place.y - y) < bubble.radius + REACH;
  });
}

/** Cục tức xì hơi sau khoảng một phút hoặc 60 lần đập, tùy cái nào tới trước. 1 là xẹp hẳn. */
export const lostAir = (hits: number, elapsedMs: number) => Math.min(1, Math.max(hits / 60, elapsedMs / 60_000));
