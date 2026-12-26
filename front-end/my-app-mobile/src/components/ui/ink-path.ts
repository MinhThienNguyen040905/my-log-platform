/** Khung "vẽ tay" (spec UC-15, Kiểu dáng khung trên mobile): góc không đều, cạnh hơi cong. Cùng `seed` thì luôn ra cùng một nét. */
function random(seed: string) {
  let state = 7;
  for (const char of seed) state = (state * 31 + char.charCodeAt(0)) % 233280;
  return () => { state = (state * 9301 + 49297) % 233280; return state / 233280; };
}

/** Đường viền kín nằm trong khung `width` × `height`, tính cả nửa nét viền. */
export function inkPath(width: number, height: number, seed: string): string {
  const next = random(seed);
  const corner = () => Math.max(0, Math.min(height / 2 - 1, width / 2 - 1, 12 + next() * 9));
  /** Độ võng của một cạnh vào phía trong. */
  const bow = () => next() * 2.6;
  const [a, b, c, d] = [corner(), corner(), corner(), corner()];
  const l = 1, t = 1, r = width - 1, m = height - 1;
  const n = (value: number) => Math.round(value * 100) / 100;
  const q = (cx: number, cy: number, x: number, y: number) => `Q${n(cx)} ${n(cy)} ${n(x)} ${n(y)}`;
  return `M${n(l + a)} ${t}${q(width / 2, t + bow(), r - b, t)}${q(r, t, r, t + b)}${q(r - bow() / 1.6, height / 2, r, m - c)}${q(r, m, r - c, m)}${
    q(width / 2, m - bow(), l + d, m)}${q(l, m, l, m - d)}${q(l + bow() / 1.6, height / 2, l, t + a)}${q(l, t, l + a, t)}Z`;
}
