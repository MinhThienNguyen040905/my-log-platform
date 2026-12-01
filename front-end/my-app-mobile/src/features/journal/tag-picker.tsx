import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';
import { createTag, type JournalTag } from './api';

type Props = {
  /** Mọi nhãn của người dùng: chỉ dùng để gợi ý khi gõ, không liệt kê sẵn. */
  tags: JournalTag[];
  selected: string[];
  onToggle: (tagId: string) => void;
  /** Gọi sau khi tạo nhãn mới; nhãn mới được gắn luôn. */
  onCreated: (tag: JournalTag) => void;
  disabled?: boolean;
};

const MAX_SUGGESTIONS = 6;
/** So khớp không phân biệt dấu (gõ "suc" ra "Sức khỏe"), hoa/thường và đ/d. */
const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').trim();

/**
 * Nhãn trong editor (spec UC-08 mục 7): chỉ hiện nhãn đã gắn (✕ để gỡ khỏi bài, không xóa khỏi tài khoản)
 * và nút "+ Nhãn"; khi gõ thì gợi ý nhãn có sẵn khớp chữ hoặc tạo nhãn mới.
 */
export function TagPicker({ tags, selected, onToggle, onCreated, disabled }: Props) {
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attached = selected.map((id) => tags.find((tag) => tag.id === id)).filter((tag): tag is JournalTag => !!tag);
  const query = normalize(name);
  const suggestions = query
    ? tags.filter((tag) => !selected.includes(tag.id) && normalize(tag.name).includes(query)).slice(0, MAX_SUGGESTIONS)
    : [];
  const exact = tags.find((tag) => normalize(tag.name) === query);

  const close = () => { setName(''); setAdding(false); setError(null); };
  const pick = (tag: JournalTag) => { tapFeedback(); if (!selected.includes(tag.id)) onToggle(tag.id); close(); };
  const create = async () => {
    const value = name.trim();
    if (!value) { close(); return; }
    if (exact) { pick(exact); return; }
    setBusy(true); setError(null);
    try { onCreated(await createTag(value)); tapFeedback(); close(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tạo nhãn.'); }
    finally { setBusy(false); }
  };

  return <View style={styles.wrap}>
    <AppText variant="eyebrow">NHÃN</AppText>
    <View style={styles.row}>
      {attached.map((tag) => <View key={tag.id} style={styles.chip}>
        <AppText style={styles.chipText}>#{tag.name}</AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={`Gỡ nhãn ${tag.name} khỏi bài`} hitSlop={10} disabled={disabled}
          onPress={() => { tapFeedback(); onToggle(tag.id); }} style={styles.remove}>
          <Ionicons name="close" size={16} color={Palette.ink} />
        </Pressable>
      </View>)}
      {!adding ? <Pressable accessibilityRole="button" accessibilityLabel="Thêm nhãn" disabled={disabled}
        onPress={() => setAdding(true)} style={styles.add}>
        <Ionicons name="add" size={18} color={Palette.ink} /><AppText style={styles.chipText}>Nhãn</AppText>
      </Pressable> : null}
    </View>
    {adding ? <View style={styles.panel}>
      <View style={styles.input}>
        <Ionicons name="pricetag-outline" size={16} color={Palette.secondary} />
        <TextInput autoFocus value={name} onChangeText={setName} placeholder="Gõ tên nhãn" placeholderTextColor={Palette.secondary}
          accessibilityLabel="Tên nhãn" maxLength={60} returnKeyType="done" onSubmitEditing={() => void create()}
          editable={!busy} style={styles.text} />
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng thêm nhãn" hitSlop={8} onPress={close}>
          <Ionicons name="close-circle" size={20} color={Palette.secondary} />
        </Pressable>
      </View>
      {suggestions.map((tag) => <Pressable key={tag.id} accessibilityRole="button" accessibilityLabel={`Gắn nhãn ${tag.name}`}
        onPress={() => pick(tag)} style={styles.option}>
        <Ionicons name="pricetag" size={16} color={Palette.ink} /><AppText>#{tag.name}</AppText>
      </Pressable>)}
      {query && !exact ? <Pressable accessibilityRole="button" accessibilityLabel={`Tạo nhãn ${name.trim()}`} disabled={busy}
        onPress={() => void create()} style={styles.option}>
        <Ionicons name="add-circle-outline" size={18} color={Palette.ink} /><AppText style={styles.bold}>Tạo nhãn “{name.trim()}”</AppText>
      </Pressable> : null}
      {query && exact && selected.includes(exact.id) ? <AppText variant="caption">Nhãn này đã được gắn.</AppText> : null}
    </View> : null}
    {error ? <AppText variant="caption" accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, paddingLeft: Spacing.three - 4, paddingRight: 4,
    borderRadius: 999, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.accent },
  chipText: { fontSize: 14, fontWeight: '600' },
  remove: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: Spacing.three - 4,
    borderRadius: 999, borderWidth: 2, borderStyle: 'dashed', borderColor: Palette.ink },
  panel: { gap: 2, padding: Spacing.two, borderRadius: 14, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  input: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.two },
  text: { flex: 1, fontSize: 16, color: Palette.ink, paddingVertical: Spacing.two },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44, paddingHorizontal: Spacing.two, borderRadius: 10 },
  bold: { fontWeight: '700' },
  error: { color: Palette.danger },
});
