import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  ReduceMotion, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { popFeedback } from '@/lib/haptics';
import { bubbleAt, bubbleCount, bubblePlace, newBubble, type Bubble } from './play-logic';
import type { PlayTone } from './play-sound-script';
import { PlayStage } from './play-stage';

const BURST_MS = 600;
type Burst = { id: number; x: number; y: number; radius: number; color: string };
type Field = { width: number; height: number; bubbles: Bubble[] };

/** Bong bóng trôi chậm lên trên, chạm thì vỡ nhẹ. Không đếm gì cả. */
export function BubbleField({ onTone, onTouch }: { onTone: PlayTone; onTouch: () => void }) {
  const still = useReducedMotion();
  const clock = useSharedValue(0);
  const nextId = useRef(0);
  const [field, setField] = useState<Field>({ width: 0, height: 0, bubbles: [] });
  const [bursts, setBursts] = useState<Burst[]>([]);
  // Sau một lúc bị che hoặc máy chậm thì đi tiếp từ chỗ cũ, không nhảy cóc.
  useFrameCallback(({ timeSincePreviousFrame }) => { clock.value += Math.min(66, timeSincePreviousFrame ?? 16); }, !still);

  const layout = (width: number, height: number) => {
    if (!width || !height || (width === field.width && height === field.height)) return;
    const count = bubbleCount(width, height), now = clock.value;
    setField({ width, height, bubbles: Array.from({ length: count }, (_, index) =>
      newBubble(nextId.current++, width, now, (height * (index + 0.5)) / count + 20)) });
  };
  const pop = (bubble: Bubble, time: number) => {
    const { width, height } = field, id = nextId.current++;
    popFeedback();
    onTone(520 - bubble.radius * 5, 260, 0.16, 0.05);
    setBursts((items) => [...items, { id, ...bubblePlace(bubble, time, height, still), radius: bubble.radius, color: bubble.color }]);
    setTimeout(() => setBursts((items) => items.filter((item) => item.id !== id)), BURST_MS + 50);
    // Quả mới vào từ mép dưới; khi giảm chuyển động thì hiện ở chỗ khác và đứng yên.
    const fresh = newBubble(id, width, time, still ? 30 + Math.random() * height : -20);
    setField((current) => ({ ...current, bubbles: current.bubbles.map((item) => (item.id === bubble.id ? fresh : item)) }));
  };
  const touch = (x: number, y: number) => {
    onTouch();
    const time = clock.value;
    const hit = bubbleAt(field.bubbles, x, y, time, field.height, still);
    if (hit) pop(hit, time);
  };
  const activate = () => {
    onTouch();
    const time = clock.value;
    const visible = field.bubbles.filter((bubble) => { const { y } = bubblePlace(bubble, time, field.height, still); return y > 0 && y < field.height; });
    if (visible.length) pop(visible[Math.floor(Math.random() * visible.length)], time);
  };

  return <View style={[StyleSheet.absoluteFill, styles.sky]}>
    <PlayStage label="Bong bóng" hint="Kích hoạt để làm vỡ một quả" onLayout={layout} onTouch={touch} onActivate={activate}>
      {field.bubbles.map((bubble) => <BubbleView key={bubble.id} bubble={bubble} clock={clock} height={field.height} still={still} />)}
      {bursts.map((burst) => <BurstView key={burst.id} burst={burst} still={still} />)}
    </PlayStage>
  </View>;
}

const BubbleView = memo(function BubbleView({ bubble, clock, height, still }: { bubble: Bubble; clock: SharedValue<number>; height: number; still: boolean }) {
  const { radius, color } = bubble, size = radius * 2, gradient = `bubble-${bubble.id}`;
  const place = useAnimatedStyle(() => {
    const { x, y } = bubblePlace(bubble, clock.value, height, still);
    return { transform: [{ translateX: x - bubble.radius }, { translateY: y - bubble.radius }] };
  });
  return <Animated.View testID="bubble" style={[styles.item, { width: size, height: size }, place]}>
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs><RadialGradient id={gradient} cx="35%" cy="32%" r="68%">
        <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.87} /><Stop offset="0.55" stopColor={color} stopOpacity={0.5} /><Stop offset="1" stopColor={color} />
      </RadialGradient></Defs>
      <Circle cx={50} cy={50} r={48} fill={`url(#${gradient})`} stroke="#5B5570" strokeOpacity={0.4} strokeWidth={3} />
      <Path d="M17 37A36 36 0 0 1 35 17" fill="none" stroke="#FFFFFF" strokeWidth={6} strokeLinecap="round" />
    </Svg>
  </Animated.View>;
});

function BurstView({ burst, still }: { burst: Burst; still: boolean }) {
  const age = useSharedValue(0);
  // Mờ dần vẫn giữ khi giảm chuyển động; chỉ bỏ phần nở ra.
  useEffect(() => { age.value = withTiming(1, { duration: BURST_MS, reduceMotion: ReduceMotion.Never }); }, [age]);
  const style = useAnimatedStyle(() => ({ opacity: 1 - age.value, transform: [{ scale: still ? 1 : 1 + age.value * 0.45 }] }));
  const size = burst.radius * 2;
  return <Animated.View style={[styles.item, { left: burst.x - burst.radius, top: burst.y - burst.radius, width: size, height: size }, style]}>
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx={50} cy={50} r={40} fill="none" stroke={burst.color} strokeWidth={5} />
      {still ? null : Array.from({ length: 7 }, (_, index) => {
        const angle = index * 0.9 + burst.radius;
        return <Circle key={index} cx={50 + Math.cos(angle) * 46} cy={50 + Math.sin(angle) * 46} r={4} fill={burst.color} />;
      })}
    </Svg>
  </Animated.View>;
}

const styles = StyleSheet.create({ sky: { backgroundColor: '#E9EAF4' }, item: { position: 'absolute' } });
