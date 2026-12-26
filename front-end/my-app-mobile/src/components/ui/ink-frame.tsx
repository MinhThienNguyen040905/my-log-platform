import { useState } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { Palette, Spacing } from '@/constants/theme';
import { inkPath } from './ink-path';

/** Chừa chỗ quanh khung cho bóng cứng và tờ lót (SVG trên Android cắt phần vẽ ra ngoài). */
const BLEED = 8;

type FrameProps = {
  /** Nét viền cố định theo giá trị này (id bài, tên khung). */
  seed: string;
  fill: string;
  shadow?: boolean;
  pressed?: boolean;
  /** Thêm một tờ giấy lót lệch phía sau. */
  stacked?: boolean;
};

/** Nền và viền mực vẽ tay, đặt làm phần tử đầu tiên trong khung. Bóng vẽ bằng SVG nên Android cũng có bóng cứng. */
export function InkFrame({ seed, fill, shadow = true, pressed = false, stacked = false }: FrameProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const path = width ? inkPath(width, height, seed) : '';
  const tilt = seed.length % 2 ? 0.7 : -0.7;
  const drop = pressed ? 1 : 4;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, !width && [styles.plain, { backgroundColor: fill }]]}
    importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
    onLayout={({ nativeEvent: { layout } }) => setSize((old) => old.width === layout.width && old.height === layout.height
      ? old : { width: layout.width, height: layout.height })}>
    {width ? <Svg width={width + BLEED * 2} height={height + BLEED * 2} style={styles.svg}>
      <G transform={`translate(${BLEED} ${BLEED})`}>
        {shadow ? <Path d={path} fill={Palette.ink} transform={`translate(${drop} ${drop})`} /> : null}
        {stacked ? <Path d={inkPath(width, height, `${seed}-under`)} fill={Palette.surface} stroke={Palette.ink} strokeWidth={1.5}
          transform={`rotate(${tilt} ${width / 2} ${height / 2})`} /> : null}
        <Path d={path} fill={fill} stroke={Palette.ink} strokeWidth={2} strokeLinejoin="round" />
      </G>
    </Svg> : null}
  </View>;
}

/** Tờ giấy viền mực cho nội dung tĩnh. */
export function InkCard({ seed, fill = Palette.surface, style, children, ...props }: ViewProps & { seed: string; fill?: string }) {
  return <View {...props} style={[styles.card, style]}><InkFrame seed={seed} fill={fill} />{children}</View>;
}

const styles = StyleSheet.create({
  svg: { position: 'absolute', left: -BLEED, top: -BLEED },
  // Trước khi biết kích thước: khung thường, tránh nháy trống.
  plain: { borderWidth: 2, borderColor: Palette.ink, borderRadius: 16 },
  card: { padding: Spacing.three, gap: Spacing.two, marginRight: 4, marginBottom: 4 },
});
