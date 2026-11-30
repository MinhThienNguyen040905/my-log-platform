import { useEffect, useId, useRef } from "react";
import "./game-console.css";

export type GameMood = "normal" | "happy" | "angry" | "sad" | "vsad";

const LABELS: Record<GameMood, string> = {
  normal: "Máy chơi game bình thường: mặt pixel cười nhẹ trên màn hình trắng",
  happy: "Máy chơi game đang vui: mắt ^ ^, hiện +1UP, máy nhảy tưng tưng",
  angry: "Máy chơi game đang giận: mắt vát, hiện ERROR!, vạch nhiễu quét màn hình",
  sad: "Máy chơi game đang buồn: mắt sụp, màn hình mờ, hiện LOW BATT",
  vsad: "Máy chơi game rất buồn: mắt X, hiện GAME OVER, hết pin",
};

export interface GameConsoleProps {
  /** Sắc thái: normal | happy | angry | sad | vsad. Đổi prop là CSS tự chuyển cảnh (280ms). */
  mood?: GameMood;
  /** Mắt dõi theo con trỏ + chạm vào máy thì nhún nhẹ. Mặc định: true. Tự tắt khi prefers-reduced-motion. */
  interactive?: boolean;
  /** Ghi đè aria-label. */
  label?: string;
  className?: string;
  /** Chiều rộng (px hoặc chuỗi CSS). Mặc định 100% của container. */
  size?: number | string;
}

export function GameConsole({ mood = "normal", interactive = true, label, className, size }: GameConsoleProps) {
  const ref = useRef<SVGSVGElement>(null);
  const u = useId().replace(/:/g, ""); // hậu tố id để nhiều máy cùng trang không trùng defs

  useEffect(() => {
    const svg = ref.current;
    if (!svg || !interactive) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const poke = svg.querySelector<SVGGElement>(".gm-poke");
    const gaze = svg.querySelector<SVGGElement>(".gm-eye-gaze");
    const MAX = 4;
    let raf = 0;
    const setGaze = (x: number, y: number) => {
      gaze?.style.setProperty("--gm-gx", x.toFixed(2) + "px");
      gaze?.style.setProperty("--gm-gy", y.toFixed(2) + "px");
    };
    const onMove = (e: PointerEvent) => {
      if (reduce.matches || e.pointerType === "touch") return;
      const r = svg.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height * 0.4);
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
          { transform: "scale(1.03,.95)", offset: 0.35 },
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
      className={className ? `game ${className}` : "game"}
      style={size !== undefined ? { width: size } : undefined}
      data-mood={mood}
      viewBox="0 0 400 420"
      role="img"
      aria-label={label ?? LABELS[mood]}
    >

            <defs>
              <path id={`gmPlus${u}`} d="M-2.5 -9 H2.5 V-2.5 H9 V2.5 H2.5 V9 H-2.5 V2.5 H-9 V-2.5 H-2.5 Z"/>
              <path id={`gmTear${u}`} d="M0 -7 C-4 -1 -5 2 -5 4 A5 5 0 0 0 5 4 C5 2 4 -1 0 -7 Z"/>
              <clipPath id={`gmAngL${u}`}><polygon points="158,121 186,130 186,148 158,148"/></clipPath>
              <clipPath id={`gmAngR${u}`}><polygon points="242,121 214,130 214,148 242,148"/></clipPath>
              <clipPath id={`gmSadL${u}`}><polygon points="158,134 186,124 186,150 158,150"/></clipPath>
              <clipPath id={`gmSadR${u}`}><polygon points="242,134 214,124 214,150 242,150"/></clipPath>
              <pattern id={`gmScan${u}`} width="4" height="4" patternUnits="userSpaceOnUse"><rect y="3" width="4" height="1" fill="#34456A" opacity=".07"/></pattern>
              <clipPath id={`gmScreen${u}`}><rect x="119" y="81" width="162" height="114" rx="12"/></clipPath>
            </defs>
            <g className="gm-float"><g className="gm-bob"><g className="gm-pose"><g className="gm-poke">
              {/* thân máy: dày ở đáy */}
              <rect x="90" y="62" width="220" height="304" rx="40" fill="#EDB23C"/>
              <rect x="90" y="48" width="220" height="304" rx="40" fill="#FFD25E"/>
              {/* viền màn hình + màn hình trắng */}
              <rect x="108" y="70" width="184" height="136" rx="20" fill="#34456A"/>
              <rect x="119" y="81" width="162" height="114" rx="12" fill="#F6FAF4"/>
              <path d="M119 93 C119 86 124 81 131 81 H196 L150 195 H131 C124 195 119 190 119 183 Z" fill="#DCE9F5" opacity=".6"/>
              {/* LED */}
              <circle cx="124" cy="63" r="3.4" fill="#D79B2D"/>
              <circle className="gm-led gm-led-m" cx="124" cy="63" r="3.4" fill="#4FE3B0"/>
              <circle className="gm-led-r" cx="124" cy="63" r="3.4" fill="#FF5A4E"/>
              <circle className="gm-led-a" cx="124" cy="63" r="3.4" fill="#FF9A1F"/>
              {/* pin trên màn hình */}
              <g className="gm-batt-s" fill="none" stroke="#1F2A40" strokeWidth="2.2"><rect x="250" y="90" width="22" height="11" rx="2.5"/><path d="M274.5 93.5 V97.5" strokeLinecap="round" strokeWidth="2.6"/><rect x="252.5" y="92.5" width="5" height="6" fill="#FF6B5B" stroke="none"/></g>
              <g className="gm-batt-v" fill="none" stroke="#FF5A4E" strokeWidth="2.2"><rect x="250" y="90" width="22" height="11" rx="2.5"/><path d="M274.5 93.5 V97.5" strokeLinecap="round" strokeWidth="2.6"/></g>
              {/* mặt kiểu pixel trên màn hình */}
              <g className="gm-eye-gaze">
                {/* bình thường: mắt khối, miệng pixel */}
                <g className="gm-f gm-f-normal">
                  <g className="gm-eye"><rect x="166" y="116" width="12" height="24" fill="#1F2A40"/><rect x="222" y="116" width="12" height="24" fill="#1F2A40"/></g>
                  <rect x="138" y="150" width="18" height="12" fill="#FF9DB0"/><rect x="244" y="150" width="18" height="12" fill="#FF9DB0"/>
                  <rect x="182" y="148" width="6" height="6" fill="#1F2A40"/><rect x="212" y="148" width="6" height="6" fill="#1F2A40"/><rect x="188" y="154" width="24" height="6" fill="#1F2A40"/>
                </g>
                {/* vui: mắt ^ ^, miệng mở pixel */}
                <g className="gm-f gm-f-happy">
                  <g className="gm-eye"><rect x="166" y="118" width="12" height="6" fill="#1F2A40"/><rect x="160" y="124" width="6" height="6" fill="#1F2A40"/><rect x="178" y="124" width="6" height="6" fill="#1F2A40"/><rect x="154" y="130" width="6" height="6" fill="#1F2A40"/><rect x="184" y="130" width="6" height="6" fill="#1F2A40"/><rect x="222" y="118" width="12" height="6" fill="#1F2A40"/><rect x="216" y="124" width="6" height="6" fill="#1F2A40"/><rect x="234" y="124" width="6" height="6" fill="#1F2A40"/><rect x="210" y="130" width="6" height="6" fill="#1F2A40"/><rect x="240" y="130" width="6" height="6" fill="#1F2A40"/></g>
                  <rect x="138" y="150" width="18" height="12" fill="#FF9DB0"/><rect x="244" y="150" width="18" height="12" fill="#FF9DB0"/>
                  <rect x="182" y="148" width="36" height="6" fill="#1F2A40"/><rect x="188" y="154" width="24" height="6" fill="#1F2A40"/><rect x="194" y="160" width="12" height="6" fill="#1F2A40"/><rect x="194" y="160" width="12" height="6" fill="#FF8FA3"/>
                </g>
                {/* giận: mắt vát bậc thang, miệng mếu pixel */}
                <g className="gm-f gm-f-angry">
                  <g className="gm-eye"><rect x="158" y="114" width="12" height="6" fill="#1F2A40"/><rect x="164" y="120" width="12" height="6" fill="#1F2A40"/><rect x="170" y="126" width="12" height="12" fill="#1F2A40"/><rect x="230" y="114" width="12" height="6" fill="#1F2A40"/><rect x="224" y="120" width="12" height="6" fill="#1F2A40"/><rect x="218" y="126" width="12" height="12" fill="#1F2A40"/></g>
                  <rect x="138" y="150" width="18" height="12" fill="#FF8585"/><rect x="244" y="150" width="18" height="12" fill="#FF8585"/>
                  <rect x="188" y="156" width="24" height="6" fill="#1F2A40"/><rect x="182" y="162" width="6" height="6" fill="#1F2A40"/><rect x="212" y="162" width="6" height="6" fill="#1F2A40"/>
                </g>
                {/* buồn: mắt sụp bậc thang, miệng mếu nhỏ */}
                <g className="gm-f gm-f-sad">
                  <g className="gm-eye"><rect x="170" y="118" width="12" height="12" fill="#1F2A40"/><rect x="164" y="124" width="6" height="6" fill="#1F2A40"/><rect x="158" y="130" width="6" height="6" fill="#1F2A40"/><rect x="218" y="118" width="12" height="12" fill="#1F2A40"/><rect x="224" y="124" width="6" height="6" fill="#1F2A40"/><rect x="230" y="130" width="6" height="6" fill="#1F2A40"/></g>
                  <rect x="138" y="152" width="18" height="12" fill="#FF9DB0"/><rect x="244" y="152" width="18" height="12" fill="#FF9DB0"/>
                  <rect x="194" y="158" width="12" height="6" fill="#1F2A40"/><rect x="188" y="164" width="6" height="6" fill="#1F2A40"/><rect x="206" y="164" width="6" height="6" fill="#1F2A40"/>
                </g>
                {/* rất buồn: mắt X, miệng gợn sóng pixel */}
                <g className="gm-f gm-f-vsad">
                  <path d="M160 118 L184 142 M184 118 L160 142 M216 118 L240 142 M240 118 L216 142" fill="none" stroke="#1F2A40" strokeWidth="7"/>
                  <rect x="138" y="152" width="18" height="12" fill="#FF9DB0"/><rect x="244" y="152" width="18" height="12" fill="#FF9DB0"/>
                  <rect x="182" y="166" width="6" height="6" fill="#1F2A40"/><rect x="188" y="160" width="6" height="6" fill="#1F2A40"/><rect x="194" y="166" width="6" height="6" fill="#1F2A40"/><rect x="200" y="160" width="6" height="6" fill="#1F2A40"/><rect x="206" y="166" width="6" height="6" fill="#1F2A40"/><rect x="212" y="160" width="6" height="6" fill="#1F2A40"/>
                </g>
              </g>
              {/* nước mắt (giọt vuông) */}
              <g className="gm-tears" clipPath={`url(#gmScreen${u})`}>
                <g transform="translate(166 146)"><rect className="gm-tear" x="-3" y="0" width="6" height="9" fill="#6FC3F0"/></g>
                <g transform="translate(234 146)"><rect className="gm-tear gm-t2" x="-3" y="0" width="6" height="9" fill="#6FC3F0"/></g>
              </g>
              {/* vạch nhiễu (giận) */}
              <g className="gm-glitch-wrap" clipPath={`url(#gmScreen${u})`}><g className="gm-glitch"><rect x="119" y="130" width="162" height="5" fill="#FF5A4E" opacity=".4"/><rect x="119" y="152" width="162" height="2" fill="#34456A" opacity=".35"/></g></g>
              {/* chữ trạng thái */}
              <g className="gm-t gm-t-happy"><text className="gm-up" x="258" y="104" textAnchor="middle">+1UP</text></g>
              <g className="gm-t gm-t-angry"><text className="gm-tb" x="144" y="101" fill="#FF5A4E">ERROR!</text></g>
              <g className="gm-t gm-t-sad"><text className="gm-tb gm-tb-slow" x="200" y="187" textAnchor="middle">LOW BATT</text></g>
              <g className="gm-t gm-t-vsad"><text className="gm-tb" x="200" y="187" textAnchor="middle">GAME OVER</text></g>
              {/* đường quét CRT */}
              <rect x="119" y="81" width="162" height="114" rx="12" fill={`url(#gmScan${u})`} clipPath={`url(#gmScreen${u})`}/>
              {/* gân giận */}
              <g transform="translate(262 108)"><g className="gm-vein"><path d="M-8 -3 Q-3 -3 -3 -8 M3 -8 Q3 -3 8 -3 M8 3 Q3 3 3 8 M-3 8 Q-3 3 -8 3" fill="none" stroke="#FF5A4E" strokeWidth="3" strokeLinecap="round"/></g></g>
              {/* phủ tối màn hình (buồn) */}
              <rect className="gm-dim" x="119" y="81" width="162" height="114" rx="12" fill="#2B3A55"/>
              {/* phím điều hướng */}
              <rect x="106" y="254" width="68" height="25" rx="9" fill="#34456A"/>
              <rect x="127.5" y="232" width="25" height="69" rx="9" fill="#34456A"/>
              {/* nút A / B */}
              <circle className="gm-btn gm-b1" cx="236" cy="278" r="15" fill="#FF7A6B"/>
              <circle className="gm-btn gm-b2" cx="270" cy="250" r="15" fill="#34C9AE"/>
              {/* start / select */}
              <g transform="rotate(-24 148 324)"><rect className="gm-btn gm-b3" x="132" y="318" width="32" height="12" rx="6" fill="#34456A"/></g>
              <g transform="rotate(-24 188 324)"><rect className="gm-btn gm-b4" x="172" y="318" width="32" height="12" rx="6" fill="#34456A"/></g>
              {/* loa */}
              <g fill="#EDB23C"><rect x="246" y="308" width="6" height="30" rx="3" transform="rotate(24 249 323)"/><rect x="260" y="308" width="6" height="30" rx="3" transform="rotate(24 263 323)"/><rect x="274" y="308" width="6" height="30" rx="3" transform="rotate(24 277 323)"/></g>
              {/* khói phì (giận) */}
              <g className="gm-puffs" fill="#FFFFFF">
                <circle className="gm-puff" cx="168" cy="46" r="6"/><circle className="gm-puff gm-pf2" cx="200" cy="42" r="7.5"/><circle className="gm-puff gm-pf3" cx="232" cy="46" r="6"/>
              </g>
            </g></g></g></g>
            {/* tia sáng pixel */}
            <g className="gm-sparks" fill="#FFFFFF">
              <g transform="translate(64 112)"><use className="gm-spark gm-sp1" href={`#gmPlus${u}`}/></g>
              <g transform="translate(340 150) scale(.75)"><use className="gm-spark gm-sp2" href={`#gmPlus${u}`}/></g>
              <g transform="translate(332 62) scale(.55)"><use className="gm-spark gm-sp3" href={`#gmPlus${u}`}/></g>
            </g>
    
    </svg>
  );
}

export default GameConsole;
