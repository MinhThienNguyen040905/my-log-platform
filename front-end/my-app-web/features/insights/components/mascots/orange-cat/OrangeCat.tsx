import { useEffect, useRef } from "react";
import "./orange-cat.css";

export type CatMood = "normal" | "happy" | "angry" | "sad" | "vsad";

const LABELS: Record<CatMood, string> = {
  normal: "Mèo cam ở trạng thái bình thường",
  happy: "Mèo cam đang vui",
  angry: "Mèo cam đang giận",
  sad: "Mèo cam đang buồn",
  vsad: "Mèo cam đang rất buồn",
};

export interface OrangeCatProps {
  /** Sắc thái: normal | happy | angry | sad | vsad. Đổi prop là CSS tự chuyển cảnh (280ms). */
  mood?: CatMood;
  /** Mắt dõi theo con trỏ và nhún đầu khi bấm. Mặc định: true. Tự tắt khi prefers-reduced-motion. */
  interactive?: boolean;
  /** Ghi đè aria-label. */
  label?: string;
  className?: string;
  /** Chiều rộng (px hoặc chuỗi CSS). Mặc định 100% của container. */
  size?: number | string;
}

const MAX_GAZE = 3.5; // px trong hệ toạ độ SVG

export function OrangeCat({
  mood = "normal",
  interactive = true,
  label,
  className,
  size,
}: OrangeCatProps) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current;
    if (!svg || !interactive) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const eyes = svg.querySelectorAll<SVGGElement>(".oc-eye-gaze");
    const poke = svg.querySelector<SVGGElement>(".oc-poke");
    let raf = 0;
    let gx = 0;
    let gy = 0;

    const setGaze = (x: number, y: number) =>
      eyes.forEach((e) => {
        e.style.setProperty("--oc-gx", `${x.toFixed(2)}px`);
        e.style.setProperty("--oc-gy", `${y.toFixed(2)}px`);
      });

    const onMove = (ev: PointerEvent) => {
      if (reduce.matches || ev.pointerType === "touch") return;
      const r = svg.getBoundingClientRect();
      const dx = ev.clientX - (r.left + r.width / 2);
      const dy = ev.clientY - (r.top + r.height * 0.47);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 260);
      gx = (dx / d) * MAX_GAZE * k;
      gy = (dy / d) * MAX_GAZE * k;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; setGaze(gx, gy); });
    };
    const onLeave = () => setGaze(0, 0);
    const onDown = () => {
      if (reduce.matches || !poke) return;
      poke.getAnimations().forEach((a) => a.cancel()); // an toàn khi bị ngắt giữa chừng
      poke.animate(
        [{ transform: "translateY(0)" }, { transform: "translateY(4px)", offset: 0.4 }, { transform: "translateY(0)" }],
        { duration: 240, easing: "cubic-bezier(0.4,0,0.2,1)" }
      );
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    svg.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      svg.removeEventListener("pointerdown", onDown);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [interactive]);

  return (
    <svg
      ref={ref}
      className={className ? `orange-cat ${className}` : "orange-cat"}
      style={size !== undefined ? { width: size } : undefined}
      data-mood={mood}
      viewBox="0 0 400 420"
      role="img"
      aria-label={label ?? LABELS[mood]}
    >

            {/* bóng đổ */}
            <ellipse cx="200" cy="384" rx="112" ry="12" fill="#3A2A22" opacity=".08"/>

            {/* đuôi */}
            <g className="oc-pose oc-tail-pose">
            <g className="oc-tail">
              <path d="M268 345 C301 348.5 323.5 340.25 335.75 325.4" fill="none" stroke="#F3A24B" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round"/><path d="M268 345 C301 348.5 323.5 340.25 335.75 325.4" fill="none" stroke="#D9822B" strokeWidth="26" strokeLinecap="butt" strokeDasharray="7 21" opacity=".55"/>
              <g className="oc-tail-2">
                <path d="M335.75 325.4 C348 310.5 350 289 342 266" fill="none" stroke="#F3A24B" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round"/><path d="M335.75 325.4 C348 310.5 350 289 342 266" fill="none" stroke="#D9822B" strokeWidth="26" strokeLinecap="butt" strokeDasharray="7 21" strokeDashoffset="17.5" opacity=".55"/>
                <g className="oc-tail-3">
                  <path d="M342 266 C336 248 352 240 360 256" fill="none" stroke="#F3A24B" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round"/>
                </g>
              </g>
            </g>
            </g>

            <g className="oc-breathe">
        
              {/* thân + đùi */}
              <ellipse cx="125" cy="336" rx="42" ry="46" fill="#F3A24B"/>
              <ellipse cx="275" cy="336" rx="42" ry="46" fill="#F3A24B"/>
              <ellipse cx="200" cy="318" rx="86" ry="66" fill="#F3A24B"/>
              {/* vằn hông */}
              <g stroke="#D9822B" strokeWidth="7" strokeLinecap="round" fill="none" opacity=".7">
                <path d="M96 322 q14 2 22 -6"/><path d="M92 342 q16 2 26 -6"/>
                <path d="M304 322 q-14 2 -22 -6"/><path d="M308 342 q-16 2 -26 -6"/>
              </g>
              {/* ngực */}
              <ellipse cx="200" cy="338" rx="44" ry="46" fill="#FFE6C4"/>
              {/* móng vuốt: vẽ sau bàn chân để gốc móng chui ra từ đệm ngón, chỉ bật ra khi giận */}
              <g className="oc-claws" fill="#FFFBF2" stroke="#A8845C" strokeWidth="1.2" strokeLinejoin="round">
                <path transform="translate(160 379)" d="M-3.4 0 Q-3.6 8 1 17 Q3 8 3.4 0 Z"/><path transform="translate(170 379)" d="M-3.4 0 Q-3.6 8 1 17 Q3 8 3.4 0 Z"/><path transform="translate(180 379)" d="M-3.4 0 Q-3.6 8 1 17 Q3 8 3.4 0 Z"/><path transform="translate(220 379)" d="M-3.4 0 Q-3.6 8 1 17 Q3 8 3.4 0 Z"/><path transform="translate(230 379)" d="M-3.4 0 Q-3.6 8 1 17 Q3 8 3.4 0 Z"/><path transform="translate(240 379)" d="M-3.4 0 Q-3.6 8 1 17 Q3 8 3.4 0 Z"/>
              </g>
              {/* chân trước */}
              <ellipse cx="170" cy="373" rx="24" ry="14" fill="#F3A24B"/>
              <ellipse cx="230" cy="373" rx="24" ry="14" fill="#F3A24B"/>
              <g stroke="#D9822B" strokeWidth="3" strokeLinecap="round" opacity=".6">
                <path d="M165 368 v8"/><path d="M175 368 v8"/><path d="M225 368 v8"/><path d="M235 368 v8"/>
              </g>
            </g>

            {/* đầu */}
            <g className="oc-pose oc-head-pose">
              <g className="oc-head-rise">
                <g className="oc-tilt">
                  <g className="oc-poke">
                    {/* tai trái (pose ngoài = sắc thái, ear trong = giật tai nền) */}
                    <g className="oc-pose oc-pose-ear-l"><g className="oc-ear-l">
                      <path d="M116 172 L108 86 Q148 96 176 128 L172 168 L136 192 Z" fill="#F3A24B" stroke="#F3A24B" strokeWidth="8" strokeLinejoin="round"/>
                      <path d="M126 150 L123 108 Q148 116 160 132 Z" fill="#F4A6A0" stroke="#F4A6A0" strokeWidth="3" strokeLinejoin="round"/>
                    </g></g>
                    {/* tai phải */}
                    <g className="oc-pose oc-pose-ear-r"><g className="oc-ear-r">
                      <path d="M284 172 L292 86 Q252 96 224 128 L228 168 L264 192 Z" fill="#F3A24B" stroke="#F3A24B" strokeWidth="8" strokeLinejoin="round"/>
                      <path d="M274 150 L277 108 Q252 116 240 132 Z" fill="#F4A6A0" stroke="#F4A6A0" strokeWidth="3" strokeLinejoin="round"/>
                    </g></g>

              
                    {/* mặt */}
                    <ellipse cx="200" cy="200" rx="94" ry="80" fill="#F3A24B"/>

                    {/* vằn trán + má */}
                    <g stroke="#D9822B" strokeWidth="7" strokeLinecap="round" fill="none" opacity=".75">
                      <path d="M200 122 v26"/><path d="M178 126 l4 20"/><path d="M222 126 l-4 20"/>
                      <path d="M110 200 h20"/><path d="M112 220 h18"/>
                      <path d="M290 200 h-20"/><path d="M288 220 h-18"/>
                    </g>

                    {/* mõm */}
                    <ellipse cx="184" cy="238" rx="25" ry="20" fill="#FFE6C4"/>
                    <ellipse cx="216" cy="238" rx="25" ry="20" fill="#FFE6C4"/>


                    {/* mắt (bình thường: tròn, mở, nhìn thẳng) */}
                    <g className="oc-eye-blink oc-l">
                      <g className="oc-gaze oc-eye-gaze">
                        <ellipse cx="160" cy="192" rx="13" ry="15" fill="#3A2A22"/>
                        <circle cx="155.5" cy="186.5" r="4.5" fill="#fff"/>
                        <circle cx="164" cy="197" r="2" fill="#fff" opacity=".9"/>
                        <ellipse className="oc-glint" cx="160" cy="203" rx="6.5" ry="2.6" fill="#fff"/>
                      </g>
                    </g>
                    <g className="oc-eye-blink oc-r">
                      <g className="oc-gaze oc-eye-gaze">
                        <ellipse cx="240" cy="192" rx="13" ry="15" fill="#3A2A22"/>
                        <circle cx="235.5" cy="186.5" r="4.5" fill="#fff"/>
                        <circle cx="244" cy="197" r="2" fill="#fff" opacity=".9"/>
                        <ellipse className="oc-glint" cx="240" cy="203" rx="6.5" ry="2.6" fill="#fff"/>
                      </g>
                    </g>

                    {/* mí cau (chỉ hiện khi giận): che phần trên mắt, cạnh chéo xuống phía mũi */}
                    <g className="oc-lid oc-l">
                      <path d="M140 168 H180 V190 L140 180 Z" fill="#F3A24B"/>
                      <path d="M145 181.2 L177 189.2" stroke="#3A2A22" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
                    </g>
                    <g className="oc-lid oc-r">
                      <path d="M260 168 H220 V190 L260 180 Z" fill="#F3A24B"/>
                      <path d="M255 181.2 L223 189.2" stroke="#3A2A22" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
                    </g>
                    {/* mí sụp (chỉ hiện khi buồn): cạnh chéo xuống phía ngoài */}
                    <g className="oc-slid oc-l">
                      <path d="M140 168 H180 V176 L140 190 Z" fill="#F3A24B"/>
                      <path d="M177 176.6 L146 188" stroke="#3A2A22" strokeWidth="2.4" strokeLinecap="round" fill="none"/>
                    </g>
                    <g className="oc-slid oc-r">
                      <path d="M260 168 H220 V176 L260 190 Z" fill="#F3A24B"/>
                      <path d="M223 176.6 L254 188" stroke="#3A2A22" strokeWidth="2.4" strokeLinecap="round" fill="none"/>
                    </g>
                    {/* nước mắt (chỉ hiện khi rất buồn): giọt rơi */}
                    <g className="oc-tears" fill="none">
                      <g transform="translate(150 212)"><g className="oc-drop oc-d1"><path d="M0 -5.5 Q4.6 1 0 4.6 Q-4.6 1 0 -5.5 Z" fill="#A9DBF8"/></g></g><g transform="translate(149 212)"><g className="oc-drop oc-d2"><path d="M0 -5.5 Q4.6 1 0 4.6 Q-4.6 1 0 -5.5 Z" fill="#A9DBF8"/></g></g><g transform="translate(250 212)"><g className="oc-drop oc-d3"><path d="M0 -5.5 Q4.6 1 0 4.6 Q-4.6 1 0 -5.5 Z" fill="#A9DBF8"/></g></g><g transform="translate(251 212)"><g className="oc-drop oc-d4"><path d="M0 -5.5 Q4.6 1 0 4.6 Q-4.6 1 0 -5.5 Z" fill="#A9DBF8"/></g></g>
                    </g>
                    {/* dấu nổi gân */}
                    <g className="oc-vein"><g transform="translate(252 146) scale(1.05)" stroke="#E4572E" strokeWidth="3.5" strokeLinecap="round" fill="none">
                      <path d="M-10 -4 Q-4 -4 -4 -10"/><path d="M4 -10 Q4 -4 10 -4"/>
                      <path d="M10 4 Q4 4 4 10"/><path d="M-4 10 Q-4 4 -10 4"/>
                    </g></g>

                    {/* mũi + miệng */}
                    <path d="M191 219 h18 l-9 11 z" fill="#F08A8A" stroke="#F08A8A" strokeWidth="4" strokeLinejoin="round"/>
                    <g className="oc-only-normal" stroke="#3A2A22" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
                      <path d="M200 232 v5"/>
                      <path d="M200 237 q-8 7 -17 2"/>
                      <path d="M200 237 q8 7 17 2"/>
                    </g>
                    <g className="oc-only-angry oc-snarl" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M200 230 v8" stroke="#3A2A22" strokeWidth="3" fill="none"/>
                      <path d="M178 243 Q190 235 200 238 Q210 235 222 243 Q216 266 200 267 Q184 266 178 243 Z" fill="#7A2230" stroke="#3A2A22" strokeWidth="3"/>
                      <ellipse cx="200" cy="261" rx="9" ry="4.5" fill="#F08A8A"/>
                      <path d="M182 241.5 L194 238.8 L188 255 Z" fill="#fff" stroke="#3A2A22" strokeWidth="1.6"/>
                      <path d="M218 241.5 L206 238.8 L212 255 Z" fill="#fff" stroke="#3A2A22" strokeWidth="1.6"/>
                    </g>
                    <g className="oc-only-sad" stroke="#3A2A22" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
                      <path d="M200 230 v6"/>
                      <path d="M200 236 Q195 235.5 189 238.5"/>
                      <path d="M200 236 Q205 235.5 211 238.5"/>
                    </g>
                    <g className="oc-only-vsad" stroke="#3A2A22" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M200 230 v6" fill="none" strokeWidth="3"/>
                      <g className="oc-sob"><path d="M191.5 244.5 Q191.5 238.5 200 238.5 Q208.5 238.5 208.5 244.5 Q200 247.5 191.5 244.5 Z" fill="#7A2230"/></g>
                    </g>
                    <g className="oc-only-happy oc-smile" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M200 230 v6" stroke="#3A2A22" strokeWidth="3" fill="none"/>
                      <path d="M200 236 Q191 245 181 237 Q186 256 200 256 Q214 256 219 237 Q209 245 200 236 Z" fill="#7A2230" stroke="#3A2A22" strokeWidth="3"/>
                      <ellipse cx="200" cy="251" rx="6" ry="3.3" fill="#F08A8A"/>
                    </g>

                    {/* ria */}
                    <g stroke="#3A2A22" strokeWidth="2" strokeLinecap="round" opacity=".35">
                      <path d="M146 240 L90 232"/><path d="M146 249 L92 254"/>
                      <path d="M254 240 L310 232"/><path d="M254 249 L308 254"/>
                    </g>
                  </g>
                </g>
              </g>
            </g>
    
    </svg>
  );
}

export default OrangeCat;
