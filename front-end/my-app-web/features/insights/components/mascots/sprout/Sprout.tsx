import { useEffect, useId, useRef, type CSSProperties } from "react";
import "./sprout.css";

export type SproutMood = "normal" | "happy" | "angry" | "sad" | "vsad";

const LABELS: Record<SproutMood, string> = {
  normal: "Cây mầm bình thường: xanh mướt, lá đung đưa nhẹ",
  happy: "Cây mầm đang vui: tươi tốt, lá bóng dựng lên",
  angry: "Cây mầm đang giận: bốc cháy",
  sad: "Cây mầm đang buồn: lá héo, rũ xuống",
  vsad: "Cây mầm rất buồn: khô quắt, lá rụng",
};

export interface SproutProps {
  /** Sắc thái: normal | happy | angry | sad | vsad. Đổi prop là CSS tự chuyển cảnh (280ms). */
  mood?: SproutMood;
  /** Chạm vào cây thì rung nhẹ. Mặc định: true. Tự tắt khi prefers-reduced-motion. */
  interactive?: boolean;
  /** Ghi đè aria-label. */
  label?: string;
  className?: string;
  /** Chiều rộng (px hoặc chuỗi CSS). Mặc định 100% của container. */
  size?: number | string;
}

export function Sprout({ mood = "normal", interactive = true, label, className, size }: SproutProps) {
  const ref = useRef<SVGSVGElement>(null);
  const uid = useId().replace(/:/g, "");
  const u = uid; // hậu tố id để nhiều cây cùng trang không trùng gradient/defs

  useEffect(() => {
    const svg = ref.current;
    if (!svg || !interactive) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const poke = svg.querySelector<SVGGElement>(".sp-poke");
    const onDown = () => {
      if (reduce.matches || !poke) return;
      poke.getAnimations().forEach((a) => a.cancel()); // an toàn khi bị ngắt giữa chừng
      poke.animate(
        [
          { transform: "rotate(0)" },
          { transform: "rotate(-3deg)", offset: 0.3 },
          { transform: "rotate(2deg)", offset: 0.65 },
          { transform: "rotate(0)" },
        ],
        { duration: 300, easing: "cubic-bezier(0.4,0,0.2,1)" }
      );
    };
    svg.addEventListener("pointerdown", onDown);
    return () => svg.removeEventListener("pointerdown", onDown);
  }, [interactive]);

  return (
    <svg
      ref={ref}
      className={className ? `sprout ${className}` : "sprout"}
      style={size !== undefined ? { width: size } : undefined}
      data-mood={mood}
      viewBox="0 0 400 420"
      role="img"
      aria-label={label ?? LABELS[mood]}
    >

            <defs>
              <g id={`spStem${u}`}><path d="M193 376 C189 342 206 320 202 252 L211 252 C219 320 204 342 208 376 Z"/><circle cx="206.5" cy="253" r="7"/></g>
              <path id={`spLeafL${u}`} d="M205 252 C190 224 150 204 116 214 Q98 220 100 238 C104 262 150 278 205 252 Z"/>
              <path id={`spLeafR${u}`} d="M207 250 C226 214 262 178 296 166 Q310 162 308 176 C304 220 258 258 207 250 Z"/>
              <linearGradient id={`spRageL${u}`} x1="1" y1=".5" x2="0" y2=".5"><stop offset=".3" stopColor="#C4461E" stopOpacity="0"/><stop offset=".62" stopColor="#C4461E" stopOpacity=".65"/><stop offset=".85" stopColor="#3A2418" stopOpacity=".92"/><stop offset="1" stopColor="#2A1A12" stopOpacity=".97"/></linearGradient>
              <linearGradient id={`spRageR${u}`} x1="0" y1="1" x2="1" y2="0"><stop offset=".3" stopColor="#C4461E" stopOpacity="0"/><stop offset=".62" stopColor="#C4461E" stopOpacity=".65"/><stop offset=".85" stopColor="#3A2418" stopOpacity=".92"/><stop offset="1" stopColor="#2A1A12" stopOpacity=".97"/></linearGradient>
              <linearGradient id={`spEdgeL${u}`} gradientUnits="userSpaceOnUse" x1="205" y1="0" x2="100" y2="0"><stop offset=".25" stopColor="#FF7A2E" stopOpacity="0"/><stop offset=".7" stopColor="#FF7A2E" stopOpacity=".9"/><stop offset="1" stopColor="#FF5A1F"/></linearGradient>
              <linearGradient id={`spEdgeLy${u}`} gradientUnits="userSpaceOnUse" x1="205" y1="0" x2="100" y2="0"><stop offset=".3" stopColor="#FFD84D" stopOpacity="0"/><stop offset=".75" stopColor="#FFD84D" stopOpacity=".85"/><stop offset="1" stopColor="#FFE98A"/></linearGradient>
              <linearGradient id={`spEdgeR${u}`} gradientUnits="userSpaceOnUse" x1="207" y1="250" x2="308" y2="166"><stop offset=".25" stopColor="#FF7A2E" stopOpacity="0"/><stop offset=".7" stopColor="#FF7A2E" stopOpacity=".9"/><stop offset="1" stopColor="#FF5A1F"/></linearGradient>
              <linearGradient id={`spEdgeRy${u}`} gradientUnits="userSpaceOnUse" x1="207" y1="250" x2="308" y2="166"><stop offset=".3" stopColor="#FFD84D" stopOpacity="0"/><stop offset=".75" stopColor="#FFD84D" stopOpacity=".85"/><stop offset="1" stopColor="#FFE98A"/></linearGradient>
              <radialGradient id={`spGlow${u}`}><stop offset="0" stopColor="#FF8A2E" stopOpacity=".55"/><stop offset=".6" stopColor="#FF8A2E" stopOpacity=".16"/><stop offset="1" stopColor="#FF8A2E" stopOpacity="0"/></radialGradient>
              <path id={`spFlameP${u}`} d="M0 0 C-11 -3 -15 -15 -8 -26 C-6 -20 -3 -18 -2 -22 C-1 -32 6 -38 8 -46 C16 -36 18 -22 14 -12 C11 -4 6 0 0 0 Z"/>
            </defs>

            <ellipse className="sp-glow" cx="205" cy="240" rx="170" ry="130" fill={`url(#spGlow${u})`}/>

            <g className="sp-poke">
              <g className="sp-top-pose"><g className="sp-top">

                {/* thân + mấu đỉnh (liền màu với lá, không viền) */}
                <use href={`#spStem${u}`} fill="#B9E480"/>
                <use className="sp-fresh" href={`#spStem${u}`} fill="#8BE04F"/>
                <use className="sp-wilt"  href={`#spStem${u}`} fill="#CDC352"/>
                <use className="sp-dry"   href={`#spStem${u}`} fill="#A06F3E"/>

                {/* lá trái */}
                <g className="sp-leaf-pose-l"><g className="sp-leaf-l"><g className="sp-leaf-shape">
                  <use href={`#spLeafL${u}`} fill="#B9E480"/>
                  <use className="sp-fresh" href={`#spLeafL${u}`} fill="#8BE04F"/>
                  <use className="sp-rage" href={`#spLeafL${u}`} fill={`url(#spRageL${u})`}/>
                  <use className="sp-wilt" href={`#spLeafL${u}`} fill="#CDC352"/>
                  <use className="sp-dry" href={`#spLeafL${u}`} fill="#A06F3E"/>
                  <path className="sp-rib" d="M205 252 Q150 244 106 232" fill="none" stroke="#6FAE45" strokeWidth="2" strokeLinecap="round"/>
                  <path className="sp-dry-line" d="M205 252 Q150 244 106 232" fill="none" stroke="#5A3B1E" strokeWidth="3" strokeLinecap="round"/>
                  <g className="sp-spot" fill="#8A6A2E"><ellipse cx="156" cy="244" rx="4" ry="2.8"/><ellipse cx="132" cy="238" rx="3.4" ry="2.4"/><ellipse cx="182" cy="251" rx="3.2" ry="2.2"/></g>
                  <g className="sp-gloss" fill="none" stroke="#fff" strokeLinecap="round" opacity=".6">
                    <path d="M132 226 Q154 216 184 232" strokeWidth="6"/><path d="M190 240 L196 244" strokeWidth="5"/>
                  </g>
                </g>
                <g className="sp-edge"><path d="M205 252 C190 224 150 204 116 214 Q98 220 100 238" fill="none" stroke={`url(#spEdgeL${u})`} strokeWidth="7" strokeLinecap="round"/><path d="M205 252 C190 224 150 204 116 214 Q98 220 100 238" fill="none" stroke={`url(#spEdgeLy${u})`} strokeWidth="2.6" strokeLinecap="round"/></g>
                <g className="sp-fire"><g transform="rotate(14 205 252)"><g transform="translate(177.7 236.6) scale(0.33 0.47)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".7s", "--dl": "-.3s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="177.7" cy="218.6" r="5" fill="#6B625C" style={{"--dl": "0.0s"} as CSSProperties}/><g transform="translate(161.0 231.8) scale(0.94 1.42)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".82s", "--dl": "-.2s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="161.0" cy="183.8" r="5" fill="#6B625C" style={{"--dl": "0.55s"} as CSSProperties}/><g transform="translate(147.0 230.4) scale(0.42 0.57)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".64s", "--dl": "-.45s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="147.0" cy="209.4" r="5" fill="#6B625C" style={{"--dl": "1.1s"} as CSSProperties}/><g transform="translate(118.2 235.4) scale(0.66 0.90)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".76s", "--dl": "-.1s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="118.2" cy="203.9" r="5" fill="#6B625C" style={{"--dl": "1.6500000000000001s"} as CSSProperties}/></g></g>
                </g></g>

                {/* lá phải */}
                <g className="sp-leaf-pose-r"><g className="sp-leaf-r"><g className="sp-leaf-shape">
                  <use href={`#spLeafR${u}`} fill="#B9E480"/>
                  <use className="sp-fresh" href={`#spLeafR${u}`} fill="#8BE04F"/>
                  <use className="sp-rage" href={`#spLeafR${u}`} fill={`url(#spRageR${u})`}/>
                  <use className="sp-wilt" href={`#spLeafR${u}`} fill="#CDC352"/>
                  <use className="sp-dry" href={`#spLeafR${u}`} fill="#A06F3E"/>
                  <path className="sp-rib" d="M207 250 Q262 222 302 170" fill="none" stroke="#6FAE45" strokeWidth="2" strokeLinecap="round"/>
                  <path className="sp-dry-line" d="M207 250 Q262 222 302 170" fill="none" stroke="#5A3B1E" strokeWidth="3" strokeLinecap="round"/>
                  <g className="sp-spot" fill="#8A6A2E"><ellipse cx="252" cy="222" rx="4" ry="2.8"/><ellipse cx="274" cy="196" rx="3.4" ry="2.4"/><ellipse cx="232" cy="238" rx="3.2" ry="2.2"/></g>
                  <g className="sp-gloss" fill="none" stroke="#fff" strokeLinecap="round" opacity=".6">
                    <path d="M270 188 Q254 204 242 230" strokeWidth="6"/><path d="M280 176 L283 181" strokeWidth="5"/>
                  </g>
                </g>
                <g className="sp-edge"><path d="M207 250 C226 214 262 178 296 166 Q310 162 308 176" fill="none" stroke={`url(#spEdgeR${u})`} strokeWidth="7" strokeLinecap="round"/><path d="M207 250 C226 214 262 178 296 166 Q310 162 308 176" fill="none" stroke={`url(#spEdgeRy${u})`} strokeWidth="2.6" strokeLinecap="round"/></g>
                <g className="sp-fire"><g transform="rotate(-22 205 252)"><g transform="translate(244.0 229.8) scale(0.77 1.14)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".72s", "--dl": "-.4s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="244.0" cy="190.8" r="5" fill="#6B625C" style={{"--dl": "0.0s"} as CSSProperties}/><g transform="translate(263.4 220.9) scale(0.33 0.43)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".66s", "--dl": "-.15s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="263.4" cy="204.4" r="5" fill="#6B625C" style={{"--dl": "0.55s"} as CSSProperties}/><g transform="translate(293.0 211.9) scale(1.04 1.61)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".8s", "--dl": "-.55s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="293.0" cy="157.9" r="5" fill="#6B625C" style={{"--dl": "1.1s"} as CSSProperties}/><g transform="translate(321.4 209.3) scale(0.39 0.57)"><ellipse cx="0" cy="-1" rx="11" ry="5" fill="#FF8A2E" opacity=".8"/><g className="sp-flame" style={{"--d": ".7s", "--dl": "-.25s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g><circle className="sp-smoke" cx="321.4" cy="188.3" r="5" fill="#6B625C" style={{"--dl": "1.6500000000000001s"} as CSSProperties}/></g></g>
                </g></g>

                {/* lấp lánh (vui) */}
                <g className="sp-sparks">
                  <g transform="translate(88 170)"><g className="sp-spark sp-s1"><path d="M0 -10 Q2 -2 10 0 Q2 2 0 10 Q-2 2 -10 0 Q-2 -2 0 -10 Z" fill="#FFD84D"/></g></g>
                  <g transform="translate(322 128)"><g className="sp-spark sp-s2"><path d="M0 -10 Q2 -2 10 0 Q2 2 0 10 Q-2 2 -10 0 Q-2 -2 0 -10 Z" fill="#FFD84D"/></g></g>
                  <g transform="translate(236 104)"><g className="sp-spark sp-s3"><path d="M0 -8 Q1.6 -1.6 8 0 Q1.6 1.6 0 8 Q-1.6 1.6 -8 0 Q-1.6 -1.6 0 -8 Z" fill="#FFD84D"/></g></g>
                </g>

                {/* lửa ở mấu đỉnh thân */}
                <g className="sp-fire"><g transform="translate(206.5 255) scale(.9 .7)"><ellipse cx="0" cy="-1" rx="13" ry="6" fill="#FF8A2E" opacity=".85"/><g className="sp-flame" style={{"--d": ".78s", "--dl": "-.25s"} as CSSProperties}><use href={`#spFlameP${u}`} fill="#FF5A1F"/><use href={`#spFlameP${u}`} fill="#FF9A2E" transform="scale(.72)"/><use href={`#spFlameP${u}`} fill="#FFE066" transform="scale(.42)"/></g></g></g>
                {/* tàn lửa */}
                <g className="sp-embers">
                  <g transform="translate(116 206)"><circle className="sp-ember sp-e1" r="2.6" fill="#FFB02E" style={{"--dx": "-6px"} as CSSProperties}/></g>
                  <g transform="translate(168 198)"><circle className="sp-ember sp-e2" r="2.6" fill="#FFB02E" style={{"--dx": "4px"} as CSSProperties}/></g>
                  <g transform="translate(206 222)"><circle className="sp-ember sp-e3" r="2.6" fill="#FFB02E" style={{"--dx": "-3px"} as CSSProperties}/></g>
                  <g transform="translate(262 180)"><circle className="sp-ember sp-e4" r="2.6" fill="#FFB02E" style={{"--dx": "6px"} as CSSProperties}/></g>
                  <g transform="translate(298 152)"><circle className="sp-ember sp-e5" r="2.6" fill="#FFB02E" style={{"--dx": "-5px"} as CSSProperties}/></g>
                </g>
              </g></g>
            </g>

            {/* nắm đất (che gốc thân) */}
            <path d="M94 392 Q110 354 200 352 Q290 354 306 392 Z" fill="#8E6B49"/>
            <path className="sp-soil-dry" d="M94 392 Q110 354 200 352 Q290 354 306 392 Z" fill="#C9A26C"/>
            <path d="M130 366 Q164 354 200 354" fill="none" stroke="#A98259" strokeWidth="5" strokeLinecap="round" opacity=".55"/>
            <g className="sp-soil-crack" fill="none" stroke="#7A5A3A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M184 378 L196 370 L204 380"/><path d="M224 372 L232 384"/>
            </g>

            {/* lá khô rụng xuống đất (rất buồn) */}
            <g className="sp-bits" fill="#A06F3E">
              <path d="M140 372 Q150 361 168 366 Q162 377 140 372 Z"/>
              <path d="M244 368 Q256 358 272 364 Q264 374 244 368 Z"/>
            </g>
    
    </svg>
  );
}

export default Sprout;
