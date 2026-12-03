import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { AppText } from '@/components/ui';
import { Fonts, Palette, Spacing } from '@/constants/theme';
import type { TipTapMark, TipTapNode } from './content';
import { freshImageUrl, imageAssetId } from './images';

/**
 * Ảnh trong bài: URL có chữ ký từ máy chủ (sống 1 giờ); tỉ lệ lấy theo ảnh thật sau khi tải.
 * Tải lỗi (thường do URL hết hạn khi màn mở lâu) thì xin URL mới một lần rồi thử lại.
 * Nơi dùng đặt `key` theo URL ban đầu để bài nạp lại thì trạng thái thử lại cũng làm mới.
 */
function EntryImage({ src: initialSrc, alt, assetId }: { src: string; alt: string; assetId: string | null }) {
  const [src, setSrc] = useState(initialSrc);
  const [ratio, setRatio] = useState(4 / 3);
  const [retried, setRetried] = useState(false);
  const [failed, setFailed] = useState(false);
  const retry = () => {
    if (retried || !assetId) { setFailed(true); return; }
    setRetried(true);
    void freshImageUrl(assetId).then(setSrc).catch(() => setFailed(true));
  };
  // Máy chủ trả URL rỗng khi ảnh không còn: báo lỗi luôn, không xin URL mới.
  if (failed || !src) {
    return <View style={styles.missing} accessible accessibilityLabel="Không tải được ảnh">
      <Ionicons name="image-outline" size={18} color={Palette.secondary} />
      <AppText variant="caption">Không tải được ảnh. Mở lại trang để thử lại.</AppText>
    </View>;
  }
  return <Image source={{ uri: src }} style={[styles.photo, { aspectRatio: ratio }]} contentFit="cover" transition={150}
    accessibilityLabel={alt || 'Ảnh trong bài'} cachePolicy="memory"
    onLoad={(event) => { const { width, height } = event.source; if (width && height) setRatio(width / height); }}
    onError={retry} />;
}

const MARK_STYLES: Record<string, TextStyle> = {
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  underline: { textDecorationLine: 'underline' },
  strike: { textDecorationLine: 'line-through' },
  code: { fontFamily: Fonts?.mono, backgroundColor: Palette.muted },
  highlight: { backgroundColor: Palette.accent },
};

function markStyle(marks: TipTapMark[] | undefined): TextStyle[] {
  const styles = (marks ?? []).map((mark) => MARK_STYLES[mark.type]).filter(Boolean);
  // Gạch chân và gạch ngang cùng lúc phải gộp vào một giá trị.
  const types = new Set((marks ?? []).map((mark) => mark.type));
  if (types.has('underline') && types.has('strike')) styles.push({ textDecorationLine: 'underline line-through' });
  return styles;
}

/** Chữ trong một khối: text (kèm kiểu), xuống dòng; NFC để dấu tiếng Việt dạng tổ hợp hiển thị đúng. */
function inline(nodes: TipTapNode[] | undefined): ReactNode[] {
  return (nodes ?? []).map((node, index) => {
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'text') return <Text key={index} style={markStyle(node.marks)}>{(node.text ?? '').normalize('NFC')}</Text>;
    return null;
  });
}

function Block({ node, index, depth }: { node: TipTapNode; index: number; depth: number }) {
  switch (node.type) {
    case 'heading': {
      const level = Number(node.attrs?.level) || 2;
      return <Text accessibilityRole="header" style={[styles.heading, level === 1 && styles.h1, level === 3 && styles.h3]}>{inline(node.content)}</Text>;
    }
    case 'blockquote':
      return <View style={styles.quote}>{(node.content ?? []).map((child, i) => <Block key={i} node={child} index={i} depth={depth + 1} />)}</View>;
    case 'bulletList':
    case 'orderedList':
      return <View style={styles.list}>{(node.content ?? []).map((item, i) => <View key={i} style={styles.item}>
        <Text style={styles.bullet}>{node.type === 'orderedList' ? `${i + 1}.` : '•'}</Text>
        <View style={styles.itemBody}>{(item.content ?? []).map((child, j) => <Block key={j} node={child} index={j} depth={depth + 1} />)}</View>
      </View>)}</View>;
    case 'promptQuestion':
      return <Text style={[styles.paragraph, styles.prompt]}>{inline(node.content)}</Text>;
    case 'image':
      return <EntryImage key={typeof node.attrs?.src === 'string' ? node.attrs.src : index} src={typeof node.attrs?.src === 'string' ? node.attrs.src : ''} assetId={imageAssetId(node)}
        alt={typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''} />;
    case 'paragraph':
      return <Text style={styles.paragraph}>{inline(node.content)}</Text>;
    default:
      return node.content ? <>{node.content.map((child, i) => <Block key={i} node={child} index={i} depth={depth} />)}</> : null;
  }
}

/** Hiển thị `contentJson` (TipTap) bằng component native ở màn chi tiết bài. */
export function RichDocument({ doc }: { doc: unknown }) {
  const root = doc as TipTapNode | null;
  if (!root?.content?.length) return <AppText variant="caption">Trang này chưa có nội dung.</AppText>;
  return <View style={styles.doc}>{root.content.map((node, index) => <Block key={index} node={node} index={index} depth={0} />)}</View>;
}

const styles = StyleSheet.create({
  doc: { gap: Spacing.two },
  paragraph: { fontSize: 18, lineHeight: 30, fontFamily: Fonts?.serif, color: Palette.ink },
  heading: { fontSize: 22, lineHeight: 30, fontWeight: '800', color: Palette.ink, marginTop: Spacing.two },
  h1: { fontSize: 26, lineHeight: 34 },
  h3: { fontSize: 19, lineHeight: 27 },
  quote: { borderLeftWidth: 4, borderLeftColor: Palette.ink, paddingLeft: Spacing.three, gap: Spacing.one },
  list: { gap: Spacing.one },
  item: { flexDirection: 'row', gap: Spacing.two },
  bullet: { fontSize: 18, lineHeight: 30, color: Palette.ink, minWidth: 20 },
  itemBody: { flex: 1 },
  prompt: { fontStyle: 'italic', color: Palette.secondary },
  photo: { width: '100%', borderRadius: 14, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.muted },
  missing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two, borderRadius: 10,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.secondary },
});
