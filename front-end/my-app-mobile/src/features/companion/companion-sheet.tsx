import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppButton, AppText, Chip, Sheet } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';
import { getTitleSuggestions, type CompanionActionCode, type CompanionHabitSuggestion } from './api';
import type { Companion } from './use-companion';
import { useTheme } from '@/providers/ThemeProvider';

type Props = {
  visible: boolean;
  companion: Companion;
  moodCode: string | null;
  onClose: () => void;
  onInsertQuestion: (question: string) => void;
  onApplyTitle: (title: string) => void;
  onRunAction: (code: CompanionActionCode) => void;
  onAcceptHabit: (suggestion: CompanionHabitSuggestion) => Promise<void>;
  onOpenTools: () => void;
};

const ACTION_ICONS: Record<CompanionActionCode, keyof typeof Ionicons.glyphMap> = {
  BREATHING_2MIN: 'leaf-outline', AMBIENT: 'musical-notes-outline', VENT_PROMPT: 'create-outline', TITLE: 'text-outline',
};

/** Trợ lý tự vấn (spec 10-companion, UC-07 mục 7): trò chuyện ngắn, gợi mở, công cụ dịu; không lưu hội thoại. */
export function CompanionSheet({ visible, companion, moodCode, onClose, onInsertQuestion, onApplyTitle, onRunAction, onAcceptHabit, onOpenTools }: Props) {
  const theme = useTheme();
  const paper = { backgroundColor: theme.paper };
  const [input, setInput] = useState('');
  const [titles, setTitles] = useState<string[]>([]);
  const [habitBusy, setHabitBusy] = useState(false);
  const [habitError, setHabitError] = useState<string | null>(null);
  const { open } = companion;
  useEffect(() => { if (visible) open(); }, [visible, open]);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    getTitleSuggestions(moodCode).then((value) => { if (active) setTitles(value.slice(0, 4)); }).catch(() => {});
    return () => { active = false; };
  }, [visible, moodCode]);

  const { state, messages, chips, typing, habit, inserted } = companion;
  const locked = state === 'CONSENT' || state === 'TOOLS_ONLY';
  const send = (text: string) => { if (!text.trim() || typing || locked) return; tapFeedback(); companion.send(text); setInput(''); };

  return <Sheet visible={visible} title="Trợ lý tự vấn" onClose={onClose}>
    <AppText variant="caption">Trò chuyện ngắn để viết tiếp hoặc bình tĩnh lại. Không lưu lại sau khi đóng; không thay thế hỗ trợ chuyên môn.</AppText>

    {titles.length ? <View style={styles.group}>
      <AppText variant="eyebrow">GỢI Ý TIÊU ĐỀ</AppText>
      <View style={styles.row}>{titles.map((title) => <Chip key={title} role="button" label={title}
        accessibilityLabel={`Dùng tiêu đề: ${title}`} onPress={() => onApplyTitle(title)} />)}</View>
    </View> : null}

    {state === 'CONSENT' ? <View style={[styles.notice, paper]} accessibilityRole="alert">
      <AppText style={styles.bold}>Trợ lý cần quyền “Xử lý bằng AI” để đọc bài bạn đang viết.</AppText>
      <AppText variant="caption">Bạn có thể bật quyền này trong phần Cài đặt › Dữ liệu và quyền riêng tư trên trang web MyLog. Trong lúc đó, công cụ dịu vẫn dùng được.</AppText>
      <AppButton title="Mở công cụ dịu" variant="secondary" onPress={onOpenTools} />
    </View> : null}
    {state === 'TOOLS_ONLY' ? <View style={[styles.notice, paper]} accessibilityRole="alert">
      <AppText style={styles.bold}>{companion.dailyLimit ? 'Đã hết lượt gợi ý hôm nay.' : 'Trợ lý đang tạm nghỉ.'}</AppText>
      <AppText variant="caption">Bạn vẫn có thể thở chậm, nghe âm thanh dịu hoặc viết xả ra trang.</AppText>
      <AppButton title="Mở công cụ dịu" variant="secondary" onPress={onOpenTools} />
    </View> : null}

    <View style={styles.messages} accessibilityLiveRegion="polite">
      {messages.map((message) => message.role === 'user'
        ? <View key={message.id} style={[styles.bubble, styles.user]}><AppText>{message.text}</AppText></View>
        : <View key={message.id} style={[styles.bubble, styles.assistant]}>
          <AppText>{message.text}</AppText>
          {message.questions?.map((question) => {
            const done = inserted.has(question);
            return <Pressable key={question} disabled={done} accessibilityRole="button"
              accessibilityLabel={done ? `Đã chèn: ${question}` : `Chèn câu hỏi vào bài: ${question}`}
              onPress={() => { tapFeedback(); companion.markInserted(question); onInsertQuestion(question); }} style={[styles.question, done && styles.done]}>
              <Ionicons name={done ? 'checkmark' : 'add'} size={16} color={Palette.ink} />
              <AppText style={styles.flex}>{question}</AppText>
            </Pressable>;
          })}
          {message.suggestedTitle ? <Chip role="button" label={`Tiêu đề: ${message.suggestedTitle}`}
            onPress={() => onApplyTitle(message.suggestedTitle!)} /> : null}
          {message.actions?.length ? <View style={styles.row}>{message.actions.map((action) =>
            <Pressable key={action.code} accessibilityRole="button" accessibilityLabel={action.label}
              onPress={() => { tapFeedback(); onRunAction(action.code); }} style={[styles.action, paper]}>
              <Ionicons name={ACTION_ICONS[action.code] ?? 'sparkles-outline'} size={16} color={Palette.ink} />
              <AppText style={styles.actionText}>{action.label}</AppText>
            </Pressable>)}</View> : null}
        </View>)}
      {typing ? <View style={[styles.bubble, styles.assistant, styles.typing]}><ActivityIndicator color={Palette.ink} />
        <AppText variant="caption">Trợ lý đang trả lời…</AppText></View> : null}
    </View>

    {habit ? <View style={[styles.notice, paper]}>
      <AppText>{habit.text}</AppText>
      {habitError ? <AppText variant="caption" accessibilityRole="alert" style={styles.error}>{habitError}</AppText> : null}
      <View style={styles.row}>
        <AppButton title={habit.type === 'LOG_EXISTING' ? 'Ghi nhận hôm nay' : 'Thêm thói quen'} loading={habitBusy}
          onPress={() => { setHabitBusy(true); setHabitError(null);
            void onAcceptHabit(habit).then(() => companion.clearHabit())
              .catch((cause) => setHabitError(cause instanceof Error ? cause.message : 'Chưa lưu được thói quen.'))
              .finally(() => setHabitBusy(false)); }} />
        <AppButton title="Không, cảm ơn" variant="secondary" onPress={companion.dismissHabit} />
      </View>
    </View> : null}

    {!locked && chips.length ? <View style={styles.row}>{chips.map((chip) => <Chip key={chip.label} role="button" label={chip.label}
      onPress={() => (chip.intent === 'EXIT' ? onClose() : send(chip.label))} />)}</View> : null}

    {!locked ? <View style={styles.composer}>
      <TextInput value={input} onChangeText={setInput} placeholder="Nhắn cho trợ lý…" placeholderTextColor={Palette.secondary}
        accessibilityLabel="Tin nhắn cho trợ lý" maxLength={300} multiline style={styles.input}
        onSubmitEditing={() => send(input)} />
      <Pressable accessibilityRole="button" accessibilityLabel="Gửi" disabled={!input.trim() || typing}
        onPress={() => send(input)} style={[styles.send, (!input.trim() || typing) && styles.done]}>
        <Ionicons name="send" size={18} color={Palette.ink} />
      </Pressable>
    </View> : null}

    <View style={styles.row}>
      {state === 'CLOSING' || companion.pendingQuestions.length ? <AppButton variant="secondary"
        title={companion.pendingQuestions.length ? `Chèn ${companion.pendingQuestions.length} câu hỏi còn lại và kết thúc` : 'Kết thúc trò chuyện'}
        onPress={() => { companion.pendingQuestions.forEach((question) => onInsertQuestion(question)); companion.end(); onClose(); }} />
        : messages.length ? <AppButton title="Tạm biệt trợ lý" variant="secondary" onPress={companion.requestClosing} /> : null}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  flex: { flex: 1 },
  bold: { fontWeight: '800' },
  notice: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.card, borderWidth: 2, borderColor: Palette.ink },
  messages: { gap: Spacing.two },
  bubble: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two, maxWidth: '92%' },
  assistant: { alignSelf: 'flex-start', backgroundColor: Palette.surface, borderWidth: 2, borderColor: Palette.ink },
  user: { alignSelf: 'flex-end', backgroundColor: Palette.accent, borderWidth: 2, borderColor: Palette.ink },
  typing: { flexDirection: 'row', alignItems: 'center' },
  question: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, padding: Spacing.two, borderRadius: 10,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.ink },
  done: { opacity: 0.45 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: Spacing.three - 4,
    borderRadius: 999, borderWidth: 2, borderColor: Palette.ink },
  actionText: { fontSize: 14, fontWeight: '700' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  input: { flex: 1, minHeight: 48, maxHeight: 120, borderWidth: 2, borderColor: Palette.ink, borderRadius: Radius.control,
    backgroundColor: Palette.surface, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: 16, color: Palette.ink },
  send: { width: 48, height: 48, borderRadius: Radius.control, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.accent,
    alignItems: 'center', justifyContent: 'center' },
  error: { color: Palette.danger },
});
