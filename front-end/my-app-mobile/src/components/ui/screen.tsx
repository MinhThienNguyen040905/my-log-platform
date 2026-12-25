import { ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';

type Props = ScrollViewProps & {
  /** `false` khi màn tự cuộn bằng FlatList. */
  scroll?: boolean;
  /** Màn trong tab bỏ cạnh dưới vì thanh tab đã xử lý safe area. */
  edges?: Edge[];
};

export function Screen({ children, contentContainerStyle, scroll = true, edges = ['top', 'left', 'right', 'bottom'], ...props }: Props) {
  const theme = useTheme();
  return <SafeAreaView style={[styles.safe, { backgroundColor: theme.canvas }]} edges={edges}>
    {scroll
      ? <ScrollView keyboardShouldPersistTaps="handled" {...props} contentContainerStyle={[styles.content, contentContainerStyle]}>
        {children}
      </ScrollView>
      : <View style={[styles.fill, contentContainerStyle]}>{children}</View>}
  </SafeAreaView>;
}

export const TAB_EDGES: Edge[] = ['top', 'left', 'right'];

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: Spacing.four, paddingVertical: Spacing.three },
  fill: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' },
});
