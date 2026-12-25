import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { HandFont, Palette } from '@/constants/theme';
import { punchFeedback } from '@/lib/haptics';
import { lostAir } from './play-logic';
import type { PlayTone } from './play-sound-script';
import { PlayStage } from './play-stage';

const BODY = 'M58 82Q150 52 242 82Q264 154 242 228Q150 252 58 228Q36 154 58 82Z';
const STEP_MS = 1000 / 60;
const MAX_FEATHERS = 16;
const FEATHER_MS = 2600;

type Face = 'angry' | 'hit' | 'calm';
type Feather = { id: number; x: number; y: number; drift: number; turn: number };
type Pose = { dent: number; dentSpeed: number; shift: number; shiftSpeed: number; tilt: number; tiltSpeed: number; owed: number };
const REST: Pose = { dent: 0, dentSpeed: 0, shift: 0, shiftSpeed: 0, tilt: 0, tiltSpeed: 0, owed: 0 };

type Props = {
  /** Chỉ hiện trên thẻ của nó. */
  name: string; onTone: PlayTone; onTouch: () => void; onFlat: () => void;
};

/** Nhân vật bằng gối: đập thì lún rồi nảy lại, đập nhiều thì xẹp. Gắn `key` mới để phồng lại. */
export function AngryLump({ name, onTone, onTouch, onFlat }: Props) {
  const still = useReducedMotion();
  const pose = useSharedValue(REST);
  const air = useSharedValue(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [face, setFace] = useState<Face>('angry');
  const [feathers, setFeathers] = useState<Feather[]>([]);
  const play = useRef({ hits: 0, firstHitAt: 0, lost: 0, nextId: 0 });
  const faceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leakTimer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => { clearTimeout(faceTimer.current); clearInterval(leakTimer.current); }, []);

  // Ba lò xo, tính theo bước 1/60 giây để không phụ thuộc tần số quét của màn hình.
  useFrameCallback(({ timeSincePreviousFrame }) => {
    const next = { ...pose.value };
    next.owed = Math.min(next.owed + (timeSincePreviousFrame ?? STEP_MS), STEP_MS * 4);
    for (; next.owed >= STEP_MS; next.owed -= STEP_MS) {
      next.dentSpeed = (next.dentSpeed - next.dent * 0.075) * 0.86; next.dent += next.dentSpeed;
      next.shiftSpeed = (next.shiftSpeed - next.shift * 0.06) * 0.88; next.shift += next.shiftSpeed;
      next.tiltSpeed = (next.tiltSpeed - next.tilt * 0.06) * 0.88; next.tilt += next.tiltSpeed;
    }
    pose.value = next;
  }, !still);

  const leak = () => {
    const state = play.current;
    if (state.lost >= 1) return;
    state.lost = lostAir(state.hits, Date.now() - state.firstHitAt);
    air.value = withTiming(state.lost, { duration: 300 });
    if (state.lost >= 1) { clearInterval(leakTimer.current); onFlat(); }
  };
  /** `x`, `y` theo khung 300 × 300 của nhân vật. */
  const hit = (x: number, y: number) => {
    onTouch();
    const state = play.current;
    if (state.lost >= 1) return;
    if (!state.hits) { state.firstHitAt = Date.now(); leakTimer.current = setInterval(leak, 1000); }
    state.hits += 1;
    punchFeedback();
    onTone(120 - state.lost * 30, 62, 0.2, 0.22);
    leak();
    setFace('hit');
    clearTimeout(faceTimer.current);
    faceTimer.current = setTimeout(() => {
      setFace(state.lost > 0.75 ? 'calm' : 'angry');
      if (still) pose.value = REST;
    }, 300);
    if (still) { pose.value = { ...REST, dent: 0.16 }; return; }
    const side = (150 - x) / 100;
    pose.modify((value) => {
      'worklet';
      return { ...value, dentSpeed: value.dentSpeed + 0.075, shiftSpeed: value.shiftSpeed + side * 3.4, tiltSpeed: value.tiltSpeed + side * 1.5 };
    });
    const added = [0, 1].map(() => ({ id: state.nextId++, x, y, drift: (Math.random() - 0.5) * 150, turn: Math.random() * 360 }));
    setFeathers((items) => [...items, ...added].slice(-MAX_FEATHERS));
    setTimeout(() => setFeathers((items) => items.filter((item) => !added.some(({ id }) => id === item.id))), FEATHER_MS);
  };

  const side = Math.min(size.width, size.height), left = (size.width - side) / 2, top = (size.height - side) / 2, unit = side / 300;
  const touch = (stageX: number, stageY: number) => {
    const x = (stageX - left) / unit, y = (stageY - top) / unit;
    if (x > 30 && x < 270 && y > 50 && y < 255) hit(x, y);
  };
  const body = useAnimatedStyle(() => {
    const pressed = Math.max(-0.2, Math.min(0.5, pose.value.dent));
    return { transform: [{ translateX: pose.value.shift * unit }, { rotate: `${pose.value.tilt}deg` },
      { scaleX: (1 + air.value * 0.1) * (1 + pressed * 0.45) }, { scaleY: (1 - air.value * 0.42) * (1 - pressed) }] };
  });
  const shadow = useAnimatedStyle(() => ({
    transform: [{ scaleX: (1 + air.value * 0.1) * (1 + Math.max(-0.2, Math.min(0.5, pose.value.dent)) * 0.45) }],
  }));

  return <View style={[StyleSheet.absoluteFill, styles.wall]}>
    <PlayStage label="Cục tức bằng gối" hint="Kích hoạt để đập" onLayout={(width, height) => setSize({ width, height })}
      onTouch={touch} onActivate={() => hit(100 + Math.random() * 100, 140)}>
      {side ? <>
        <View style={[styles.floor, { top: top + side * 0.72 }]} />
        <View style={[styles.square, { left, top, width: side, height: side }]}>
          <Animated.View style={[StyleSheet.absoluteFill, shadow]}>
            <Svg width={side} height={side} viewBox="0 0 300 300"><Ellipse cx={150} cy={246} rx={100} ry={13} fill="#9FB0A8" /></Svg>
          </Animated.View>
          <Animated.View testID="lump" style={[StyleSheet.absoluteFill, styles.body, body]}><Pillow side={side} face={face} name={name.trim()} /></Animated.View>
          {feathers.map((feather) => <FeatherView key={feather.id} feather={feather} unit={unit} />)}
        </View>
      </> : null}
    </PlayStage>
  </View>;
}

const Pillow = memo(function Pillow({ side, face, name }: { side: number; face: Face; name: string }) {
  const line = { fill: 'none', stroke: Palette.ink, strokeWidth: 6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return <Svg width={side} height={side} viewBox="0 0 300 300">
    <Path d="M62 82 38 66l8 30zM238 82l24-16-8 30zM60 226l-24 14 10-32zM240 226l24 14-10-32z" fill="#C96F63" stroke={Palette.ink} strokeWidth={4} strokeLinejoin="round" />
    <Path d={BODY} fill="#E89486" />
    <Path d="M242 82Q264 154 242 228Q150 252 58 228Q52 212 49 196Q150 224 212 196Q236 150 226 77Z" fill="#D67F72" />
    <Path d="M76 94Q120 78 168 78" fill="none" stroke="#F8C3B8" strokeWidth={8} strokeLinecap="round" />
    <Path d={BODY} fill="none" stroke={Palette.ink} strokeWidth={4} strokeLinejoin="round" />
    {face === 'angry' ? <G><Path {...line} d="M94 110l34 12M206 110l-34 12M130 166q20-14 40 0" /><Path {...line} d="M114 134v3M186 134v3" strokeWidth={13} /></G>
      : face === 'hit' ? <G><Path {...line} d="M98 118l22 12-22 12M202 118l-22 12 22 12" /><Ellipse cx={150} cy={164} rx={10} ry={8} fill={Palette.ink} /></G>
        : <Path {...line} d="M98 130q14 11 28 0M174 130q14 11 28 0M134 160q16 11 32 0" />}
    {name ? <G>
      <Rect x={82} y={182} width={136} height={34} rx={7} fill="#FFF8EA" stroke={Palette.ink} strokeWidth={3} />
      <SvgText x={150} y={206} textAnchor="middle" fontFamily={HandFont} fontSize={name.length > 13 ? 15 : name.length > 9 ? 18 : 22} fill={Palette.ink}>{name}</SvgText>
    </G> : null}
  </Svg>;
});

/** Lông gối bay lên một chút rồi rơi chậm và mờ dần. */
function FeatherView({ feather, unit }: { feather: Feather; unit: number }) {
  const age = useSharedValue(0);
  useEffect(() => { age.value = withTiming(1, { duration: FEATHER_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }); }, [age]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - age.value,
    transform: [{ translateX: (feather.drift * age.value + Math.sin(age.value * 9) * 8) * unit },
      { translateY: (-150 * age.value + 220 * age.value * age.value) * unit }, { rotate: `${feather.turn + age.value * 240}deg` }],
  }));
  return <Animated.View style={[styles.square, { left: feather.x * unit, top: feather.y * unit }, style]}>
    <Svg width={24} height={14} viewBox="-2 -6 24 14"><Path d="M0 0q9-8 20-4q-7 9-20 4z" fill="#FFFFFF" stroke="#8B9B94" strokeWidth={1.5} /></Svg>
  </Animated.View>;
}

const styles = StyleSheet.create({
  wall: { backgroundColor: '#DCE6E3' },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#C9D5CF' },
  square: { position: 'absolute' },
  // Lún và nghiêng quanh đáy gối.
  body: { transformOrigin: ['50%', `${(238 / 300) * 100}%`, 0] },
});
