import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { AppButton, AppText } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';

/** Nhịp 4-4-4 như web (`useBreathingTimer`): hít vào, giữ, thở ra, mỗi pha 4 giây; tổng 2 phút. */
const PHASES = [
  { short: 'Hít vào', scale: 1, color: '#ECFCCB' },
  { short: 'Giữ', scale: 1, color: '#FEF3C7' },
  { short: 'Thở ra', scale: 0.62, color: '#E0F2FE' },
] as const;
const PHASE_SECONDS = 4;
export const BREATHING_SECONDS = 120;

export function useBreathingTimer(onComplete?: () => void) {
  const [secondsLeft, setSecondsLeft] = useState(BREATHING_SECONDS);
  const [running, setRunning] = useState(false);
  const done = useRef(onComplete);
  useEffect(() => { done.current = onComplete; }, [onComplete]);
  useEffect(() => {
    if (!running) return undefined;
    const interval = setInterval(() => setSecondsLeft((previous) => {
      if (previous <= 1) { setRunning(false); done.current?.(); return 0; }
      return previous - 1;
    }), 1000);
    return () => clearInterval(interval);
  }, [running]);
  const start = useCallback(() => { setSecondsLeft(BREATHING_SECONDS); setRunning(true); }, []);
  const stop = useCallback(() => setRunning(false), []);
  const elapsed = BREATHING_SECONDS - secondsLeft;
  const phase = Math.floor(elapsed / PHASE_SECONDS) % PHASES.length;
  const count = (elapsed % PHASE_SECONDS) + 1;
  const label = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
  return { running, phase, count, label, start, stop };
}

type Props = ReturnType<typeof useBreathingTimer>;

/** Bong bóng phồng khi hít vào, giữ nguyên khi giữ, xẹp khi thở ra; đứng yên khi bật giảm chuyển động. */
export function BreathingExercise({ running, phase, count, label, start, stop }: Props) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(0.62);
  useEffect(() => {
    const target = running ? PHASES[phase].scale : 0.62;
    scale.value = reduced ? target : withTiming(target, { duration: PHASE_SECONDS * 1000, easing: Easing.inOut(Easing.quad) });
  }, [running, phase, reduced, scale]);
  const bubble = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <View style={styles.wrap} accessibilityLabel="Thở chậm 2 phút">
    <AppText variant="caption" style={styles.center}>Hít vào 4 nhịp · giữ 4 nhịp · thở ra 4 nhịp. Cứ theo vòng tròn là được.</AppText>
    <View style={styles.stage}>
      <View style={styles.ring} />
      <Animated.View style={[styles.bubble, { backgroundColor: running ? PHASES[phase].color : Palette.surface }, bubble]} />
      <View style={styles.counter} accessibilityLiveRegion="polite">
        {running ? <>
          <AppText style={styles.count}>{count}</AppText>
          <AppText style={styles.phase}>{PHASES[phase].short}</AppText>
        </> : <AppText style={styles.phase}>Sẵn sàng</AppText>}
      </View>
    </View>
    <AppText style={styles.time} accessibilityLabel={`Còn ${label}`}>{label}</AppText>
    {running
      ? <AppButton title="Dừng thở" variant="secondary" onPress={() => { tapFeedback(); stop(); }} />
      : <AppButton title="Bắt đầu thở" onPress={() => { tapFeedback(); start(); }} />}
  </View>;
}

const SIZE = 220;
const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
  center: { textAlign: 'center' },
  stage: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(17,17,17,0.2)' },
  bubble: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 2, borderColor: Palette.ink },
  counter: { alignItems: 'center' },
  count: { fontSize: 56, lineHeight: 62, fontWeight: '900' },
  phase: { fontSize: 15, fontWeight: '800' },
  time: { fontSize: 24, fontWeight: '900' },
});
