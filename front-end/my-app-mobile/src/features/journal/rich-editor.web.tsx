import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Fonts, Palette, Spacing } from '@/constants/theme';
import { documentText, textDocument } from './api';
import type { RichEditorAreaProps } from './rich-editor.types';
import { pageStyles, WritingPage } from './writing-page';

/**
 * Bản Expo web: tentap cần thêm `react-native-web-webview` nên web dùng ô viết văn bản thuần (mỗi dòng một
 * đoạn). Màn editor chỉ cho sửa ở đây khi bài không có định dạng (`isPlainDocument`), nên không mất định dạng.
 */
export function RichEditorArea({ initialContent, placeholder, editable, onChange, header, pageHeader, footer, controllerRef }: RichEditorAreaProps) {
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
    };
    return () => { controllerRef.current = null; };
  }, [controllerRef]);
  return <KeyboardAvoidingView style={styles.fill}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={pageStyles.scroll}>
      <View style={pageStyles.above}>{header}</View>
      <WritingPage>
      {pageHeader}
      <TextInput value={text} editable={editable} multiline textAlignVertical="top" placeholder={placeholder}
        placeholderTextColor={Palette.secondary} accessibilityLabel="Nội dung" scrollEnabled={false} style={styles.body}
        onChangeText={(value) => { setText(value); onChange(textDocument(value)); }} />
      {footer}
      </WritingPage>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { minHeight: 320, fontSize: 18, lineHeight: 30, fontFamily: Fonts?.serif, color: Palette.ink, paddingVertical: Spacing.two },
});
