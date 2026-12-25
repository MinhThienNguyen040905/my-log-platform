import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';
import { tapFeedback } from '@/lib/haptics';
import { useAmbientPlayer } from '@/features/calming/ambient-player';
import { AMBIENT_TRACKS } from '@/features/calming/ambient-script';
import { AmbientChip, suggestedTrack } from '@/features/calming/ambient-suggestion';
import { useBreathingTimer } from '@/features/calming/breathing';
import { CalmingSheet, VENT_PROMPT_TEXT, type CalmingTab } from '@/features/calming/calming-sheet';
import type { RichEditorController } from '@/features/journal/rich-editor.types';
import { SafetySupportModal } from '@/features/safety/safety-support-modal';
import { completeHabitById, createGoal, createHabit, listGoals } from '@/features/selfcare/api';
import { getTitleSuggestions, type CompanionActionCode, type CompanionHabitSuggestion } from './api';
import { CompanionSheet } from './companion-sheet';
import { useCompanion } from './use-companion';

type Options = {
  controllerRef: RefObject<RichEditorController | null>;
  getDraft: () => { title: string; text: string };
  moodCode: string | null;
  /** Tâm trạng người dùng vừa chọn trong lần mở editor này (không tính giá trị có sẵn của bài), để gợi ý âm thanh như web. */
  pickedMood: string | null;
  onApplyTitle: (title: string) => void;
  timezone: string;
};

function todayIn(timezone: string) {
  try { return new Date().toLocaleDateString('sv-SE', { timeZone: timezone }); } catch { return new Date().toISOString().slice(0, 10); }
}

/**
 * Trợ lý tự vấn + công cụ dịu cho editor (spec UC-07 mục 7, 10-companion). Trả về nút cho thanh trên cùng
 * và các pop-up; âm thanh dịu và hội thoại chỉ sống khi editor còn mở.
 */
export function useEditorAssist({ controllerRef, getDraft, moodCode, pickedMood, onApplyTitle, timezone }: Options) {
  const [dismissedMood, setDismissedMood] = useState<string | null>(null);
  const [companionOpen, setCompanionOpen] = useState(false);
  const [calmingOpen, setCalmingOpen] = useState(false);
  const [calmingTab, setCalmingTab] = useState<CalmingTab>('BREATHING');
  const [safetyOpen, setSafetyOpen] = useState(false);
  /** Bài thở mở từ trợ lý: thở xong thì báo trợ lý (`TOOL_COMPLETED`). */
  const fromCompanion = useRef(false);
  const player = useAmbientPlayer();
  const companion = useCompanion({
    getDraft, getMoodCode: () => moodCode,
    onSafetyFlow: () => { setCompanionOpen(false); setSafetyOpen(true); },
  });
  const { toolCompleted } = companion;
  const breathing = useBreathingTimer(useCallback(() => {
    if (fromCompanion.current) { fromCompanion.current = false; toolCompleted('BREATHING_2MIN'); }
  }, [toolCompleted]));

  const insert = (text: string, kind: 'prompt' | 'plain') => controllerRef.current?.insertParagraph(text, kind);
  const openTools = (tab: CalmingTab, viaCompanion = false) => {
    fromCompanion.current = viaCompanion && tab === 'BREATHING';
    setCalmingTab(tab); setCompanionOpen(false); setCalmingOpen(true);
  };
  const runAction = (code: CompanionActionCode) => {
    if (code === 'BREATHING_2MIN') openTools('BREATHING', true);
    else if (code === 'AMBIENT') openTools('MUSIC', true);
    else if (code === 'VENT_PROMPT') { insert(VENT_PROMPT_TEXT, 'plain'); setCompanionOpen(false); }
    else if (code === 'TITLE') {
      const suggested = [...companion.messages].reverse().find((message) => message.suggestedTitle)?.suggestedTitle;
      if (suggested) onApplyTitle(suggested);
      else void getTitleSuggestions(moodCode).then((titles) => { if (titles[0]) onApplyTitle(titles[0]); }).catch(() => {});
    }
  };
  /** Ghi nhận thói quen có sẵn, hoặc tạo từ mẫu vào mục tiêu cùng nhóm (tạo mục tiêu mới nếu chưa có), như web. */
  const acceptHabit = async (suggestion: CompanionHabitSuggestion) => {
    if (suggestion.type === 'LOG_EXISTING' && suggestion.habitId) {
      await completeHabitById(suggestion.habitId, suggestion.localDate ?? todayIn(timezone), suggestion.targetValue ?? 1);
      return;
    }
    const category = suggestion.category ?? 'CUSTOM';
    const goals = await listGoals();
    const goal = goals.find((item) => item.category === category && item.status !== 'ARCHIVED')
      ?? await createGoal({ category, title: 'Chăm sóc nhịp sống mỗi ngày' });
    await createHabit(goal.id, {
      title: suggestion.presetTitle ?? 'Thói quen tự chăm sóc', targetValue: suggestion.presetTargetValue ?? 1,
      unit: suggestion.presetUnit ?? 'times', frequencyType: 'DAILY',
      toolCode: suggestion.presetToolCode ?? undefined,
    });
  };

  const fab = <AssistFab onAsk={() => setCompanionOpen(true)} onTools={() => openTools(calmingTab)} />;
  // Gợi ý âm thanh theo tâm trạng vừa chọn; đang phát thì hiện thanh để dừng nhanh mà không cần mở Công cụ dịu.
  const suggestion = pickedMood && pickedMood !== dismissedMood ? suggestedTrack(pickedMood, player.playing) : null;
  const nowPlaying = player.playing ? AMBIENT_TRACKS.find((track) => track.id === player.playing) ?? null : null;
  const ambientChip = calmingOpen ? null
    : nowPlaying ? <AmbientChip track={nowPlaying} playing onPress={player.stop} onDismiss={player.stop} />
      : suggestion ? <AmbientChip track={suggestion} playing={false} onPress={() => player.play(suggestion.id)}
        onDismiss={() => setDismissedMood(pickedMood)} /> : null;
  const overlays = <>
    {player.host}
    <CompanionSheet visible={companionOpen} companion={companion} moodCode={moodCode} onClose={() => setCompanionOpen(false)}
      onInsertQuestion={(question) => insert(question, 'prompt')} onApplyTitle={onApplyTitle} onRunAction={runAction}
      onAcceptHabit={acceptHabit} onOpenTools={() => openTools('BREATHING')} />
    <CalmingSheet visible={calmingOpen} tab={calmingTab} onTabChange={setCalmingTab} onClose={() => setCalmingOpen(false)}
      breathing={breathing} player={player} onVent={() => insert(VENT_PROMPT_TEXT, 'plain')}
      timezone={timezone} onOpenKeepsakes={() => router.push('/keepsakes')} />
    <SafetySupportModal visible={safetyOpen} onClose={() => setSafetyOpen(false)} onGoHome={() => router.replace('/journal')} />
  </>;
  return { fab, overlays, ambientChip };
}

/** Chiều cao thanh định dạng TipTap ở cuối editor native (web không có thanh này). */
const TOOLBAR_HEIGHT = Platform.OS === 'web' ? 0 : 58;

/** Bàn phím đang mở cao bao nhiêu, để nút nổi luôn nằm trên bàn phím. */
function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height;
}

/**
 * Nút công cụ nổi (spec UC-08 mục 7): vòng tròn nhỏ góc phải dưới, nằm trên thanh định dạng và bàn phím;
 * chạm để bung "Hỏi AI" và "Công cụ dịu".
 */
function AssistFab({ onAsk, onTools }: { onAsk: () => void; onTools: () => void }) {
  const [open, setOpen] = useState(false);
  const keyboard = useKeyboardHeight();
  const choose = (action: () => void) => { tapFeedback(); setOpen(false); action(); };
  return <View style={[styles.fabWrap, { bottom: keyboard + TOOLBAR_HEIGHT + Spacing.three }]} pointerEvents="box-none">
    {open ? <View style={styles.menu}>
      <Pressable accessibilityRole="button" accessibilityLabel="Hỏi AI" onPress={() => choose(onAsk)} style={styles.option}>
        <Ionicons name="chatbubbles-outline" size={18} color={Palette.ink} /><AppText style={styles.optionText}>Hỏi AI</AppText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Công cụ dịu" onPress={() => choose(onTools)} style={styles.option}>
        <Ionicons name="leaf-outline" size={18} color={Palette.ink} /><AppText style={styles.optionText}>Công cụ dịu</AppText>
      </Pressable>
    </View> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Đóng công cụ' : 'Mở công cụ'}
      accessibilityState={{ expanded: open }} onPress={() => { tapFeedback(); setOpen((value) => !value); }}
      style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}>
      <Ionicons name={open ? 'close' : 'sparkles'} size={22} color={Palette.ink} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  fabWrap: { position: 'absolute', right: Spacing.three, alignItems: 'flex-end', gap: Spacing.two },
  menu: { gap: Spacing.two, alignItems: 'flex-end' },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44, paddingHorizontal: Spacing.three,
    borderRadius: 999, borderWidth: 2, borderColor: Palette.ink, backgroundColor: Palette.surface,
    shadowColor: Palette.ink, shadowOffset: { width: 2, height: 2 }, shadowOpacity: 1, shadowRadius: 0, elevation: 3 },
  optionText: { fontWeight: '800' },
  fab: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 2,
    borderColor: Palette.ink, backgroundColor: Palette.accent,
    shadowColor: Palette.ink, shadowOffset: { width: 3, height: 3 }, shadowOpacity: 1, shadowRadius: 0, elevation: 5 },
  fabPressed: { transform: [{ translateX: 2 }, { translateY: 2 }], shadowOpacity: 0, elevation: 0 },
});
