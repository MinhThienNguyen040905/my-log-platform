import { router } from 'expo-router';
import { useCallback, useRef, useState, type RefObject } from 'react';
import { IconButton } from '@/components/ui';
import { useAmbientPlayer } from '@/features/calming/ambient-player';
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
export function useEditorAssist({ controllerRef, getDraft, moodCode, onApplyTitle, timezone }: Options) {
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
      unit: suggestion.presetUnit ?? 'times', frequencyType: 'DAILY', daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      toolCode: suggestion.presetToolCode ?? undefined,
    });
  };

  const buttons = <>
    <IconButton icon="leaf-outline" label="Công cụ dịu" onPress={() => openTools(calmingTab)} />
    <IconButton icon="chatbubbles-outline" label="Trợ lý tự vấn" onPress={() => setCompanionOpen(true)} />
  </>;
  const overlays = <>
    {player.host}
    <CompanionSheet visible={companionOpen} companion={companion} moodCode={moodCode} onClose={() => setCompanionOpen(false)}
      onInsertQuestion={(question) => insert(question, 'prompt')} onApplyTitle={onApplyTitle} onRunAction={runAction}
      onAcceptHabit={acceptHabit} onOpenTools={() => openTools('BREATHING')} />
    <CalmingSheet visible={calmingOpen} tab={calmingTab} onTabChange={setCalmingTab} onClose={() => setCalmingOpen(false)}
      breathing={breathing} player={player} onVent={() => insert(VENT_PROMPT_TEXT, 'plain')} />
    <SafetySupportModal visible={safetyOpen} onClose={() => setSafetyOpen(false)} onGoHome={() => router.replace('/journal')} />
  </>;
  return { buttons, overlays };
}
