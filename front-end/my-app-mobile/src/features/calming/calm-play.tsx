import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton, AppText, IconButton, SegmentedControl, TextField } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { AngryLump } from './angry-lump';
import { BubbleField } from './bubble-field';
import { usePlaySound } from './play-sound';

type Toy = 'BUBBLES' | 'LUMP';
/** Câu hỏi cuối, bỏ qua được. Câu trả lời chỉ chọn câu nói tiếp theo, không lưu và không gửi. */
type Closing = 'ASK' | 'CALMER' | 'NOT_YET' | null;
const HINTS: Record<Toy, string> = {
  BUBBLES: 'Nghỉ tay một chút. Chạm vào bong bóng, hoặc chỉ ngồi nhìn chúng trôi.',
  LUMP: 'Đập, chọc hay ấn đều được. Tên bạn đặt không được lưu.',
};
const REPLIES = {
  ASK: 'Bạn thấy dịu hơn chút nào chưa?',
  CALMER: 'Mừng cho bạn. Trang viết vẫn ở nguyên đó.',
  NOT_YET: 'Không sao cả. Bạn có thể thở chậm một lát, hoặc quay lại viết khi muốn.',
};

type Props = { full: boolean; onFullChange: (full: boolean) => void; onBreathe: () => void; onBackToWriting: () => void };

/** Chơi dịu (UC-34): hai trò yên tĩnh. Không điểm, không đếm giờ, không gọi mạng, không lưu gì. */
export function CalmPlay({ full, onFullChange, onBreathe, onBackToWriting }: Props) {
  const [toy, setToy] = useState<Toy>('BUBBLES');
  const [name, setName] = useState('');
  const [flat, setFlat] = useState(false);
  const [round, setRound] = useState(0);
  const [closing, setClosing] = useState<Closing>(null);
  const sound = usePlaySound();
  const hideClosing = () => setClosing(null);
  const tone: typeof sound.play = (...args) => { if (sound.on) sound.play(...args); };

  return <View style={styles.fill}>
    <SegmentedControl accessibilityLabel="Chọn trò" value={toy} onChange={(next) => { setToy(next); setFlat(false); hideClosing(); }}
      options={[{ value: 'BUBBLES', label: 'Bong bóng' }, { value: 'LUMP', label: 'Cục tức' }]} />
    <View style={[styles.stage, full && styles.stageFull]}>
      {toy === 'BUBBLES' ? <BubbleField onTone={tone} onTouch={hideClosing} />
        : <AngryLump key={round} name={name} onTone={tone} onTouch={hideClosing} onFlat={() => setFlat(true)} />}
      <View style={styles.size}><IconButton icon={full ? 'contract-outline' : 'expand-outline'} label={full ? 'Thu nhỏ' : 'Mở toàn màn hình'}
        onPress={() => onFullChange(!full)} /></View>
    </View>
    {closing ? <View style={styles.card} accessibilityLiveRegion="polite">
      <AppText style={styles.bold}>{REPLIES[closing]}</AppText>
      <View style={styles.actions}>
        {closing === 'ASK' ? <>
          <AppButton title="Có" variant="secondary" style={styles.small} onPress={() => setClosing('CALMER')} />
          <AppButton title="Chưa" variant="secondary" style={styles.small} onPress={() => setClosing('NOT_YET')} />
          <AppButton title="Bỏ qua" variant="secondary" style={styles.small} onPress={hideClosing} />
        </> : <>
          {closing === 'NOT_YET' ? <AppButton title="Thở chậm" variant="secondary" style={styles.small} onPress={onBreathe} /> : null}
          <AppButton title="Quay lại viết" variant="secondary" style={styles.small} onPress={onBackToWriting} />
        </>}
      </View>
    </View> : <>
      {flat ? <View style={styles.card} accessibilityLiveRegion="polite">
        <AppText><AppText style={styles.bold}>Nó xẹp rồi.</AppText> Tay bạn chắc cũng mỏi. Thở chậm một lát nhé?</AppText>
        <View style={styles.actions}>
          <AppButton title="Thở chậm" style={styles.small} onPress={onBreathe} />
          <AppButton title="Phồng lại" variant="secondary" style={styles.small} onPress={() => { setFlat(false); setRound((value) => value + 1); }} />
        </View>
      </View> : <>
        {/* Tắt sửa lỗi và gợi ý chữ: tên này chỉ ở trong trò chơi. */}
        {toy === 'LUMP' ? <TextField label="Đặt tên cho nó" value={name} onChangeText={setName} maxLength={18} placeholder="Ví dụ: Deadline"
          autoComplete="off" autoCorrect={false} spellCheck={false} importantForAutofill="no" /> : null}
        <AppText variant="caption">{HINTS[toy]}</AppText>
      </>}
      <View style={styles.actions}>
        <AppButton title={sound.on ? 'Tắt âm thanh' : 'Bật âm thanh'} variant="secondary" style={styles.small} onPress={sound.toggle} />
        <AppButton title="Xong" variant="secondary" style={styles.small} onPress={() => setClosing('ASK')} />
      </View>
    </>}
    {sound.host}
  </View>;
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, gap: Spacing.three },
  stage: { height: 300, overflow: 'hidden', borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.card },
  stageFull: { height: undefined, flexGrow: 1, minHeight: 260 },
  size: { position: 'absolute', top: 6, right: 6, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface },
  card: { gap: Spacing.two, padding: Spacing.three, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control, backgroundColor: Palette.surface },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  small: { minHeight: 44, paddingHorizontal: Spacing.three },
  bold: { fontWeight: '700' },
});
