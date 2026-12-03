import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { AppText } from '@/components/ui';
import { Fonts, Palette, Spacing } from '@/constants/theme';
import { documentText, textDocument } from './api';
import type { RichEditorAreaProps } from './rich-editor.types';

/**
 * Bản Expo web: tentap cần thêm `react-native-web-webview` nên web dùng ô viết văn bản thuần (mỗi dòng một
 * đoạn). Màn editor chỉ cho sửa ở đây khi bài không có định dạng (`isPlainDocument`), nên không mất định dạng.
 */
export function RichEditorArea({ initialContent, placeholder, editable, onChange, header, footer, controllerRef, onOpenEmoji }: RichEditorAreaProps) {
  const [text, setText] = useState(() => (initialContent ? documentText(initialContent) : ''));
  const latest = useRef({ text, onChange });
  useEffect(() => { latest.current = { text, onChange }; }, [text, onChange]);
  useEffect(() => {
    if (!controllerRef) return;
    // Văn bản thuần: câu được thêm thành dòng mới ở cuối bài.
    controllerRef.current = {
      insertParagraph: (line) => {
        const next = latest.current.text ? `${latest.current.text.replace(/\n+$/, '')}\n${line}\n` : `${line}\n`;
        setText(next); latest.current.onChange(textDocument(next));
      },
      // Ô văn bản thuần không biết vị trí con trỏ ở đây: thêm vào cuối bài.
      insertText: (value) => {
        const next = `${latest.current.text}${value}`;
        setText(next); latest.current.onChange(textDocument(next));
      },
    };
    return () => { controllerRef.current = null; };
  }, [controllerRef]);
  return <KeyboardAvoidingView style={styles.fill}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {header}
      {editable && onOpenEmoji ? <Pressable accessibilityRole="button" accessibilityLabel="Chèn emoji" onPress={onOpenEmoji} style={styles.emoji}>
        <Ionicons name="happy-outline" size={20} color={Palette.ink} /><AppText style={styles.emojiText}>Emoji</AppText>
      </Pressable> : null}
      <TextInput value={text} editable={editable} multiline textAlignVertical="top" placeholder={placeholder}
        placeholderTextColor={Palette.secondary} accessibilityLabel="Nội dung" scrollEnabled={false} style={styles.body}
        onChangeText={(value) => { setText(value); onChange(textDocument(value)); }} />
      {footer}
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.six, gap: Spacing.three },
  emoji: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: Spacing.three - 4,
    borderRadius: 999, borderWidth: 2, borderColor: Palette.ink },
  emojiText: { fontSize: 14, fontWeight: '700' },
  body: { minHeight: 320, fontSize: 18, lineHeight: 30, fontFamily: Fonts?.serif, color: Palette.ink, paddingVertical: Spacing.two },
});
