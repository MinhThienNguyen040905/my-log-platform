import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText, Chip } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { createTag, type JournalTag } from './api';

type Props = {
  tags: JournalTag[];
  selected: string[];
  onToggle: (tagId: string) => void;
  /** Gọi sau khi tạo nhãn mới; nhãn mới được chọn luôn. */
  onCreated: (tag: JournalTag) => void;
  disabled?: boolean;
};

/** Chọn nhãn có sẵn hoặc tạo nhãn mới ngay trong editor (spec UC-08 mục 7). */
export function TagPicker({ tags, selected, onToggle, onCreated, disabled }: Props) {
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const value = name.trim();
    if (!value) { setAdding(false); return; }
    const existing = tags.find((tag) => tag.name.toLocaleLowerCase('vi') === value.toLocaleLowerCase('vi'));
    if (existing) { if (!selected.includes(existing.id)) onToggle(existing.id); setName(''); setAdding(false); return; }
    setBusy(true); setError(null);
    try { onCreated(await createTag(value)); setName(''); setAdding(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tạo nhãn.'); }
    finally { setBusy(false); }
  };
  return <View style={styles.wrap}>
    <AppText variant="eyebrow">NHÃN</AppText>
    <View style={styles.row}>
      {tags.map((tag) => <Chip key={tag.id} role="checkbox" label={`#${tag.name}`} accessibilityLabel={`Nhãn ${tag.name}`}
        selected={selected.includes(tag.id)} disabled={disabled} onPress={() => onToggle(tag.id)} />)}
      {adding
        ? <View style={styles.input}>
          <TextInput autoFocus value={name} onChangeText={setName} placeholder="Tên nhãn" placeholderTextColor={Palette.secondary}
            accessibilityLabel="Tên nhãn mới" maxLength={60} returnKeyType="done" onSubmitEditing={() => void submit()}
            onBlur={() => { if (!name.trim()) setAdding(false); }} editable={!busy} style={styles.text} />
          <Pressable accessibilityRole="button" accessibilityLabel="Tạo nhãn" disabled={busy} onPress={() => void submit()} hitSlop={8}>
            <Ionicons name="checkmark-circle" size={22} color={Palette.ink} />
          </Pressable>
        </View>
        : <Pressable accessibilityRole="button" accessibilityLabel="Thêm nhãn mới" disabled={disabled}
          onPress={() => setAdding(true)} style={styles.add}>
          <Ionicons name="add" size={18} color={Palette.ink} /><AppText style={styles.addText}>Nhãn mới</AppText>
        </Pressable>}
    </View>
    {error ? <AppText variant="caption" accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: Spacing.three - 4,
    borderRadius: 999, borderWidth: 2, borderStyle: 'dashed', borderColor: Palette.ink },
  addText: { fontSize: 14, fontWeight: '600' },
  input: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: Spacing.three - 4,
    borderRadius: 999, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface },
  text: { minWidth: 110, fontSize: 14, color: Palette.ink, paddingVertical: 6 },
  error: { color: Palette.danger },
});
