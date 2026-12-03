import { useEffect, useId, useRef } from "react";
import "./coffee-cup.css";

export type CupMood = "normal" | "happy" | "angry" | "sad" | "vsad";

const LABELS: Record<CupMood, string> = {
  normal: "Ly cà phê bọt kem bình thường: mặt cười nhẹ, hơi nóng bay lên",
  happy: "Ly cà phê bọt kem đang vui: mắt tròn xoe, ly nhún nhảy",
  angry: "Ly cà phê bọt kem đang giận: mắt xếch, hơi nước phì mạnh",
  sad: "Ly cà phê bọt kem đang buồn: mắt sụp, chóp kem xẹp nghiêng",
  vsad: "Ly cà phê bọt kem rất buồn: bọt xẹp, nước mắt rơi",
};

export interface CoffeeCupProps {
  /** Sắc thái: normal | happy | angry | sad | vsad. Đổi prop là CSS tự chuyển cảnh (280ms). */
  mood?: CupMood;
  /** Mắt dõi theo con trỏ + chạm vào ly thì bọt nhún nhẹ. Mặc định: true. Tự tắt khi prefers-reduced-motion. */
  interactive?: boolean;
  /** Ghi đè aria-label. */
  label?: string;
  className?: string;
  /** Chiều rộng (px hoặc chuỗi CSS). Mặc định 100% của container. */
  size?: number | string;
}

export function CoffeeCup({ mood = "normal", interactive = true, label, className, size }: CoffeeCupProps) {
  const ref = useRef<SVGSVGElement>(null);
  const u = useId().replace(/:/g, ""); // hậu tố id để nhiều ly cùng trang không trùng defs

  useEffect(() => {
    const svg = ref.current;
    if (!svg || !interactive) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const poke = svg.querySelector<SVGGElement>(".cp-poke");
    const gaze = svg.querySelector<SVGGElement>(".cp-eye-gaze");
    const MAX = 4;
    let raf = 0;
    const setGaze = (x: number, y: number) => {
      gaze?.style.setProperty("--cp-gx", x.toFixed(2) + "px");
      gaze?.style.setProperty("--cp-gy", y.toFixed(2) + "px");
    };
    const onMove = (e: PointerEvent) => {
      if (reduce.matches || e.pointerType === "touch") return;
      const r = svg.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height * 0.55);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 260);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setGaze((dx / d) * MAX * k, (dy / d) * MAX * k));
    };
    const onLeave = () => setGaze(0, 0);
    const onDown = () => {
      if (reduce.matches || !poke) return;
      poke.getAnimations().forEach((a) => a.cancel()); // an toàn khi bị ngắt giữa chừng
      poke.animate(
        [
          { transform: "scale(1,1)" },
          { transform: "scale(1.025,.96)", offset: 0.35 },
          { transform: "scale(.99,1.012)", offset: 0.7 },
          { transform: "scale(1,1)" },
        ],
        { duration: 300, easing: "cubic-bezier(0.4,0,0.2,1)" }
      );
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    svg.addEventListener("pointerdown", onDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      svg.removeEventListener("pointerdown", onDown);
    };
  }, [interactive]);

  return (
    <svg
      ref={ref}
      className={className ? `cup ${className}` : "cup"}
      style={size !== undefined ? { width: size } : undefined}
      data-mood={mood}
      viewBox="0 0 400 420"
      role="img"
      aria-label={label ?? LABELS[mood]}
    >

            <defs>
              <linearGradient id={`cpFoam${u}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFDF8"/><stop offset=".8" stopColor="#FFFDF8"/><stop offset=".8" stopColor="#DDB78C"/><stop offset="1" stopColor="#DDB78C"/></linearGradient>
              <path id={`cpBodyP${u}`} d="M98 252 L302 252 C302 302 288 352 262 366 Q200 380 138 366 C112 352 98 302 98 252 Z"/>
              <path id={`cpHandleP${u}`} d="M296 274 C342 268 348 330 282 340" fill="none" strokeWidth="15" strokeLinecap="round"/>
              <path id={`cpTear${u}`} d="M0 -7 C-4 -1 -5 2 -5 4 A5 5 0 0 0 5 4 C5 2 4 -1 0 -7 Z"/>
              <path id={`cpStar${u}`} d="M0 -9 L2.2 -2.2 L9 0 L2.2 2.2 L0 9 L-2.2 2.2 L-9 0 L-2.2 -2.2 Z"/>
              <clipPath id={`cpAngL${u}`}><polygon points="158,220.5 188,230 188,242 158,242"/></clipPath>
              <clipPath id={`cpAngR${u}`}><polygon points="242,220.5 212,230 212,242 242,242"/></clipPath>
              <clipPath id={`cpSadL${u}`}><polygon points="158,227 188,221 188,242 158,242"/></clipPath>
              <clipPath id={`cpSadR${u}`}><polygon points="242,227 212,221 212,242 242,242"/></clipPath>
            </defs>
            <g className="cp-pose"><g className="cp-bob"><g className="cp-shk"><g className="cp-poke">
              {/* đĩa lót */}
              <ellipse cx="200" cy="372" rx="128" ry="13" fill="#E6CDB0"/>
              {/* quai + thân ly */}
              <use href={`#cpHandleP${u}`} stroke="#E9AD82"/>
              <use href={`#cpBodyP${u}`} fill="#E9AD82"/>
              {/* lớp phủ màu theo sắc thái */}
              <g className="cp-tint cp-tint-ang"><use href={`#cpHandleP${u}`} stroke="#E0664B"/><use href={`#cpBodyP${u}`} fill="#E0664B"/></g>
              <g className="cp-tint cp-tint-sad"><use href={`#cpHandleP${u}`} stroke="#CDA98E"/><use href={`#cpBodyP${u}`} fill="#CDA98E"/></g>
              <g className="cp-tint cp-tint-vs"><use href={`#cpHandleP${u}`} stroke="#B7A294"/><use href={`#cpBodyP${u}`} fill="#B7A294"/></g>
              {/* miệng ly + cà phê */}
              <ellipse cx="200" cy="252" rx="103" ry="15" fill="#F3C9A4"/>
              <ellipse cx="200" cy="253" rx="92" ry="10" fill="#7A4B2E"/>
              {/* hơi nóng */}
              <g transform="translate(0 -38)" stroke="#FFFBF4" strokeWidth="7" strokeLinecap="round" fill="none">
                <path className="cp-steam cp-s1" d="M166 150 C156 136 176 128 166 114"/>
                <path className="cp-steam cp-s2" d="M200 140 C190 124 210 116 200 100"/>
                <path className="cp-steam cp-s3" d="M234 150 C224 136 244 128 234 114"/>
              </g>
              {/* bọt kem = khuôn mặt */}
              <g className="cp-foam-pose"><g className="cp-foam">
                <g className="cp-tip"><g className="cp-tip-l">
                  <path fill="#FFFDF8" d="M176 172 C172 152 192 148 204 126 C212 142 230 148 226 168 C224 176 180 178 176 172 Z"/>
                  <path fill="#FBEBD3" d="M154 194 C150 174 172 166 196 164 L208 164 C232 166 250 174 246 194 C240 202 160 202 154 194 Z"/>
                  <g fill="none" stroke="#F2DFC4" strokeWidth="3" strokeLinecap="round" opacity=".85">
                    <path d="M160 190 C186 184 222 178 242 182"/>
                    <path d="M184 166 C196 160 214 156 222 160"/>
                  </g>
                </g></g>
                <path fill="#FFFDF8" d="M128 220 C122 198 146 188 172 186 L228 186 C256 188 278 198 272 220 C264 228 136 228 128 220 Z"/>
                <path d="M98 256 C92 230 120 214 160 210 L240 210 C280 214 308 230 302 256 C300 266 290 264 282 267 C272 271 262 265 252 268 C242 271 232 266 222 269 C212 272 204 267 196 269 C186 272 176 267 166 269 C156 271 146 266 136 268 C126 270 118 265 114 267 C106 268 100 264 98 256 Z" fill={`url(#cpFoam${u})`}/>
                <path d="M136 216 C170 208 232 196 266 200" fill="none" stroke="#F2DFC4" strokeWidth="3" strokeLinecap="round" opacity=".85"/>
                <g className="cp-eyes"><g className="cp-eye-gaze">
                  {/* bình thường */}
                  <g className="cp-f cp-f-normal">
                    <ellipse className="cp-eye" cx="172" cy="228" rx="5.5" ry="7.5" fill="#5A3A2A"/>
                    <ellipse className="cp-eye" cx="228" cy="228" rx="5.5" ry="7.5" fill="#5A3A2A"/>
                    <path d="M188 242 Q200 249 212 242" fill="none" stroke="#5A3A2A" strokeWidth="4" strokeLinecap="round"/>
                  </g>
                  {/* vui: mắt tròn xoe, miệng mở nhỏ */}
                  <g className="cp-f cp-f-happy">
                    <g className="cp-eye"><ellipse cx="171" cy="226" rx="7.5" ry="9" fill="#5A3A2A"/><circle cx="173.6" cy="222.6" r="2.6" fill="#fff"/></g>
                    <g className="cp-eye"><ellipse cx="229" cy="226" rx="7.5" ry="9" fill="#5A3A2A"/><circle cx="231.6" cy="222.6" r="2.6" fill="#fff"/></g>
                    <path d="M188 239 Q200 253 212 239 Z" fill="#5A3A2A" stroke="#5A3A2A" strokeWidth="3" strokeLinejoin="round"/>
                    <path d="M194 247 Q200 251 206 247 Q200 244 194 247 Z" fill="#E88F7A"/>
                  </g>
                  {/* giận: mắt xếch, miệng mếu */}
                  <g className="cp-f cp-f-angry">
                    <ellipse className="cp-eye" cx="172" cy="228" rx="6" ry="7.5" fill="#5A3A2A" clipPath={`url(#cpAngL${u})`}/>
                    <ellipse className="cp-eye" cx="228" cy="228" rx="6" ry="7.5" fill="#5A3A2A" clipPath={`url(#cpAngR${u})`}/>
                    <path d="M188 247 Q200 239 212 247" fill="none" stroke="#5A3A2A" strokeWidth="4" strokeLinecap="round"/>
                  </g>
                  {/* buồn: mắt sụp, miệng mếu nhẹ */}
                  <g className="cp-f cp-f-sad">
                    <g className="cp-eye"><ellipse cx="172" cy="230" rx="6" ry="8" fill="#5A3A2A" clipPath={`url(#cpSadL${u})`}/><circle cx="173.6" cy="231" r="1.8" fill="#fff"/></g>
                    <g className="cp-eye"><ellipse cx="228" cy="230" rx="6" ry="8" fill="#5A3A2A" clipPath={`url(#cpSadR${u})`}/><circle cx="229.6" cy="231" r="1.8" fill="#fff"/></g>
                    <path d="M190 247 Q200 242 210 247" fill="none" stroke="#5A3A2A" strokeWidth="4" strokeLinecap="round"/>
                  </g>
                  {/* rất buồn: mắt nhắm tịt, miệng run, nước mắt */}
                  <g className="cp-f cp-f-vsad" fill="none" stroke="#5A3A2A" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M165 222 L180 230 L165 238"/>
                    <path d="M235 222 L220 230 L235 238"/>
                    <path d="M187 250 Q193.5 244 200 250 Q206.5 256 213 250"/>
                  </g>
                </g></g>
                {/* gân giận */}
                <g transform="translate(268 222)"><g className="cp-vein"><path d="M-8 -3 Q-3 -3 -3 -8 M3 -8 Q3 -3 8 -3 M8 3 Q3 3 3 8 M-3 8 Q-3 3 -8 3" fill="none" stroke="#E0533A" strokeWidth="2.8" strokeLinecap="round"/></g></g>
                {/* nước mắt */}
                <g className="cp-tears">
                  <g transform="translate(172 238)"><use className="cp-tear" href={`#cpTear${u}`} fill="#8FD3F4"/></g>
                  <g transform="translate(228 238)"><use className="cp-tear cp-t2" href={`#cpTear${u}`} fill="#8FD3F4"/></g>
                </g>
              </g></g>
              {/* lấp lánh (vui) */}
              <g className="cp-sparks" fill="#FFD25E">
                <g transform="translate(78 196)"><use className="cp-spark cp-sp1" href={`#cpStar${u}`}/></g>
                <g transform="translate(322 170) scale(.8)"><use className="cp-spark cp-sp2" href={`#cpStar${u}`}/></g>
                <g transform="translate(90 120) scale(.6)"><use className="cp-spark cp-sp3" href={`#cpStar${u}`}/></g>
              </g>
            </g></g></g></g>
    
    </svg>
  );
}

export default CoffeeCup;
