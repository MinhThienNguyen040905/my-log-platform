import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BlockquoteBridge, BoldBridge, BulletListBridge, CodeBridge, CoreBridge, HardBreakBridge, HeadingBridge, HighlightBridge,
  HistoryBridge, ImageBridge, ItalicBridge, ListItemBridge, OrderedListBridge, PlaceholderBridge, RichText, StrikeBridge, UnderlineBridge,
  useBridgeState, useEditorBridge, type EditorBridge,
} from '@10play/tentap-editor';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';
import type { TipTapNode } from './content';
import type { RichEditorAreaProps } from './rich-editor.types';

/** Chữ trong WebView của editor: serif, dòng thoáng, nền trong suốt như trang giấy. */
const EDITOR_CSS = `
  * { font-family: 'Noto Serif', 'Droid Serif', Georgia, serif; }
  body, .ProseMirror { background: transparent; color: ${Palette.ink}; font-size: 18px; line-height: 30px; margin: 0; padding: 0; }
  .ProseMirror { min-height: 300px; padding: 4px 0 24px; outline: none; }
  h1 { font-size: 26px; line-height: 34px; } h2 { font-size: 22px; line-height: 30px; } h3 { font-size: 19px; line-height: 28px; }
  h1, h2, h3 { font-family: system-ui, sans-serif; font-weight: 800; margin: 18px 0 6px; }
  blockquote { border-left: 4px solid ${Palette.ink}; margin: 8px 0; padding: 2px 0 2px 14px; color: ${Palette.secondary}; }
  ul, ol { padding-left: 24px; } p { margin: 0 0 10px; }
  mark { background: ${Palette.accent}; } code { font-family: monospace; background: ${Palette.muted}; padding: 0 3px; border-radius: 4px; }
  .is-editor-empty:first-child::before { color: ${Palette.secondary}; }
  img { display: block; box-sizing: border-box; max-width: 100%; height: auto; margin: 8px 0 12px; border: 2px solid ${Palette.ink}; border-radius: 12px; }
`;

/**
 * Chỉ các khối/kiểu chữ backend chấp nhận (`TipTapContent`). Code và highlight không có nút nhưng vẫn bật
 * để bài viết từ web giữ nguyên khi sửa trên mobile.
 */
function bridges(placeholder: string) {
  return [
    CoreBridge.configureCSS(EDITOR_CSS), BoldBridge, ItalicBridge, UnderlineBridge, StrikeBridge, CodeBridge, HighlightBridge,
    HeadingBridge, BulletListBridge, OrderedListBridge, ListItemBridge, BlockquoteBridge, HardBreakBridge, HistoryBridge,
    ImageBridge, PlaceholderBridge.configureExtension({ placeholder }),
  ];
}

type State = ReturnType<typeof useBridgeState>;
/** Nút chữ hiển thị đúng kiểu nó tạo ra (B đậm, I nghiêng…); nút còn lại dùng icon. */
type Tool = { label: string; run: (editor: EditorBridge) => void; icon?: keyof typeof Ionicons.glyphMap;
  text?: string; textStyle?: TextStyle; active?: (state: State) => boolean; enabled?: (state: State) => boolean };
const TOOLS: Tool[] = [
  { text: 'B', textStyle: { fontWeight: '900' }, label: 'Chữ đậm', run: (e) => e.toggleBold(), active: (s) => s.isBoldActive },
  { text: 'I', textStyle: { fontStyle: 'italic', fontFamily: 'serif' }, label: 'Chữ nghiêng', run: (e) => e.toggleItalic(), active: (s) => s.isItalicActive },
  { text: 'U', textStyle: { textDecorationLine: 'underline' }, label: 'Gạch chân', run: (e) => e.toggleUnderline(), active: (s) => s.isUnderlineActive },
  { text: 'S', textStyle: { textDecorationLine: 'line-through' }, label: 'Gạch ngang', run: (e) => e.toggleStrike(), active: (s) => s.isStrikeActive },
  { text: 'H', textStyle: { fontWeight: '900' }, label: 'Đề mục', run: (e) => e.toggleHeading(2), active: (s) => s.headingLevel === 2 },
  { icon: 'list', label: 'Danh sách chấm', run: (e) => e.toggleBulletList(), active: (s) => s.isBulletListActive },
  { text: '1.', textStyle: { fontWeight: '800' }, label: 'Danh sách số', run: (e) => e.toggleOrderedList(), active: (s) => s.isOrderedListActive },
  { icon: 'chatbox-ellipses-outline', label: 'Trích dẫn', run: (e) => e.toggleBlockquote(), active: (s) => s.isBlockquoteActive },
  { icon: 'arrow-undo', label: 'Hoàn tác', run: (e) => e.undo(), enabled: (s) => s.canUndo },
  { icon: 'arrow-redo', label: 'Làm lại', run: (e) => e.redo(), enabled: (s) => s.canRedo },
];

function Toolbar({ editor, onPickImage, imageBusy }: { editor: EditorBridge; onPickImage?: () => void; imageBusy?: boolean }) {
  const state = useBridgeState(editor);
  return <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}
    contentContainerStyle={styles.tools} accessibilityRole="toolbar" accessibilityLabel="Định dạng chữ">
    {onPickImage ? <Pressable accessibilityRole="button" accessibilityLabel={imageBusy ? 'Đang tải ảnh' : 'Chèn ảnh'}
      accessibilityState={{ disabled: imageBusy, busy: imageBusy }} disabled={imageBusy}
      onPress={() => { tapFeedback(); onPickImage(); }} style={[styles.tool, imageBusy && styles.toolDisabled]}>
      {imageBusy ? <ActivityIndicator color={Palette.ink} /> : <Ionicons name="image-outline" size={20} color={Palette.ink} />}
    </Pressable> : null}
    {TOOLS.map((tool) => {
      const active = tool.active?.(state) ?? false;
      const enabled = tool.enabled?.(state) ?? true;
      return <Pressable key={tool.label} accessibilityRole="button" accessibilityLabel={tool.label}
        accessibilityState={{ selected: active, disabled: !enabled }} disabled={!enabled}
        onPress={() => { tapFeedback(); tool.run(editor); }}
        style={[styles.tool, active && styles.toolActive, !enabled && styles.toolDisabled]}>
        {tool.text
          ? <Text style={[styles.toolText, tool.textStyle]}>{tool.text}</Text>
          : <Ionicons name={tool.icon ?? 'ellipse'} size={20} color={Palette.ink} />}
      </Pressable>;
    })}
  </ScrollView>;
}

/** Tên cho screen reader đọc khi chạm vào vùng viết trong WebView. Tách riêng để vùng viết không vẽ lại theo từng phím. */
function WritingLabel({ editor }: { editor: EditorBridge }) {
  const { isReady } = useBridgeState(editor);
  useEffect(() => {
    if (isReady) editor.injectJS("document.querySelector('.ProseMirror')?.setAttribute('aria-label', 'Nội dung nhật ký'); true;");
  }, [isReady, editor]);
  return null;
}

/**
 * Vùng viết TipTap trên native (tentap, TipTap trong WebView): ghi/đọc đúng `contentJson` như web.
 * WebView tự cao theo nội dung nên cuộn cùng các ô phía trên; thanh định dạng nằm dưới, ngay trên bàn phím.
 */
export function RichEditorArea({ initialContent, placeholder, editable, onChange, header, footer, controllerRef, onPickImage,
  imageBusy }: RichEditorAreaProps) {
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; }, [onChange]);
  const [extensions] = useState(() => bridges(placeholder));
  const editor = useEditorBridge({
    bridgeExtensions: extensions,
    initialContent: initialContent ?? undefined,
    dynamicHeight: true,
    avoidIosKeyboard: false,
    editable,
    onChange: () => { void editor.getJSON().then((doc) => latest.current(doc as TipTapNode)).catch(() => {}); },
  });
  useEffect(() => {
    if (!controllerRef) return;
    controllerRef.current = {
      insertParagraph: (text, kind) => {
        editor.insertContent([
          { type: 'paragraph', content: [{ type: 'text', text, ...(kind === 'prompt' ? { marks: [{ type: 'italic' }] } : {}) }] },
          { type: 'paragraph' },
        ]);
      },
      insertImage: (src) => editor.setImage(src),
    };
    return () => { controllerRef.current = null; };
  }, [controllerRef, editor]);
  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {header}
      <View style={styles.body} accessibilityLabel="Nội dung">
        <WritingLabel editor={editor} />
        <RichText editor={editor} style={styles.web} containerStyle={styles.web} />
      </View>
      {footer}
    </ScrollView>
    {editable ? <View style={styles.toolbar}><Toolbar editor={editor} onPickImage={onPickImage} imageBusy={imageBusy} /></View> : null}
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.six, gap: Spacing.three },
  body: { minHeight: 320 },
  web: { backgroundColor: 'transparent' },
  toolbar: { borderTopWidth: 2, borderTopColor: Palette.ink, backgroundColor: Palette.surface },
  tools: { gap: 4, paddingHorizontal: Spacing.two, paddingVertical: 6 },
  tool: { minWidth: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  toolActive: { backgroundColor: Palette.accent, borderWidth: 2, borderColor: Palette.ink },
  toolDisabled: { opacity: 0.35 },
  toolText: { fontSize: 18, color: Palette.ink },
});
