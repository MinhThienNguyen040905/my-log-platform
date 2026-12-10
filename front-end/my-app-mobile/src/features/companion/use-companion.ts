import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { companionDraft, postCompanionTurn, toCompanionMood, type CompanionActionCode, type CompanionHabitSuggestion,
  type CompanionHistoryTurn, type CompanionIntent, type CompanionTurnResponse } from './api';

const MAX_HISTORY_TURNS = 8;

export type CompanionMessage = {
  id: string; role: 'assistant' | 'user'; text: string;
  questions?: string[]; suggestedTitle?: string | null; actions?: CompanionTurnResponse['immediateActions'];
};
/** LISTENING: trò chuyện; CONSENT: cần `AI_PROCESSING`; TOOLS_ONLY: trợ lý không dùng được, chỉ còn công cụ dịu. */
export type CompanionPanelState = 'LISTENING' | 'CONSENT' | 'TOOLS_ONLY' | 'CLOSING';

type Options = {
  getDraft: () => { title: string; text: string };
  getMoodCode: () => string | null;
  onSafetyFlow: () => void;
};

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${++seq}`;

/**
 * Máy trạng thái của trợ lý, cùng thứ tự xử lý với web (`useCompanionConversation`) và spec UC-07 mục 7.
 * Hội thoại chỉ sống trong bộ nhớ của editor; đóng editor là mất.
 */
export function useCompanion(options: Options) {
  const opts = useRef(options);
  useEffect(() => { opts.current = options; });
  const [started, setStarted] = useState(false);
  const [state, setState] = useState<CompanionPanelState>('LISTENING');
  const [messages, setMessages] = useState<CompanionMessage[]>([]);
  const [chips, setChips] = useState<CompanionTurnResponse['chips']>([]);
  const [typing, setTyping] = useState(false);
  const [habit, setHabit] = useState<CompanionHabitSuggestion | null>(null);
  const [inserted, setInserted] = useState<ReadonlySet<string>>(new Set());
  /** Panel bị khóa vì hết lượt gợi ý hôm nay (khác "tạm nghỉ"). */
  const [dailyLimit, setDailyLimit] = useState(false);
  const history = useRef<CompanionHistoryTurn[]>([]);
  const request = useRef(0);
  const habitDismissed = useRef(false);

  const remember = useCallback((turn: CompanionHistoryTurn) => {
    history.current = [...history.current, turn].slice(-MAX_HISTORY_TURNS);
  }, []);
  const reset = useCallback(() => {
    request.current++;
    setMessages([]); setChips([]); setTyping(false); setHabit(null); setInserted(new Set());
    history.current = []; habitDismissed.current = false; setStarted(false); setState('LISTENING'); setDailyLimit(false);
  }, []);

  const handle = useCallback((response: CompanionTurnResponse) => {
    switch (response.status) {
      case 'CONSENT_REQUIRED': setState('CONSENT'); setChips([]); return;
      // Có dấu hiệu nguy cơ: không hiện trả lời, xóa hội thoại và mở màn hỗ trợ an toàn.
      case 'SAFETY_FLOW': reset(); opts.current.onSafetyFlow(); return;
      case 'UNAVAILABLE': setState('TOOLS_ONLY'); setChips([]); return;
      // Hết lượt hôm nay: trợ lý tự báo trong khung chat rồi khóa ô nhắn (spec 10-companion mục 3b).
      case 'DAILY_LIMIT':
        setMessages((previous) => [...previous, { id: nextId('a'), role: 'assistant',
          text: response.reply ?? 'Hôm nay bạn đã dùng hết lượt gợi ý.' }]);
        setChips([]); setDailyLimit(true); setState('TOOLS_ONLY'); return;
      default: {
        // REPLY, hoặc BLOCKED với câu trung tính do backend trả về.
        const text = response.reply ?? '…';
        remember({ role: 'assistant', text });
        setMessages((previous) => [...previous, { id: nextId('a'), role: 'assistant', text, questions: response.questions,
          suggestedTitle: response.suggestedTitle, actions: response.immediateActions }]);
        setChips(response.chips ?? []);
        // Tâm trạng "rất tệ": không bao giờ đưa thêm việc phải làm.
        if (response.habitSuggestion && !habitDismissed.current && toCompanionMood(opts.current.getMoodCode()) !== 'very_bad') {
          setHabit(response.habitSuggestion);
        }
        setState(response.nextState === 'CLOSING' ? 'CLOSING' : 'LISTENING');
      }
    }
  }, [remember, reset]);

  const run = useCallback(async (intent: CompanionIntent, message: string, completedTool?: CompanionActionCode) => {
    const id = ++request.current;
    setTyping(true);
    try {
      const draft = opts.current.getDraft();
      const response = await postCompanionTurn({
        intent, message, draft: companionDraft(draft.title, draft.text), completedTool, history: history.current,
        context: { moodCode: toCompanionMood(opts.current.getMoodCode()), stressScore: null, energyScore: null,
          sleepMinutes: null, localHour: new Date().getHours() },
      });
      if (id === request.current) handle(response);
    } catch (cause) {
      if (id !== request.current) return;
      // Hết phiên: app tự đưa về đăng nhập, không báo "trợ lý tạm nghỉ" gây hiểu nhầm.
      if (!(cause instanceof ApiError && cause.status === 401)) setState('TOOLS_ONLY');
    } finally { if (id === request.current) setTyping(false); }
  }, [handle]);

  const open = useCallback(() => {
    if (started) return;
    setStarted(true);
    void run('OPEN', '');
  }, [started, run]);
  const send = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setMessages((previous) => [...previous, { id: nextId('u'), role: 'user', text: trimmed }]);
    remember({ role: 'user', text: trimmed });
    setState('LISTENING');
    void run('FREE_TEXT', trimmed);
  }, [remember, run]);
  const toolCompleted = useCallback((code: CompanionActionCode) => {
    if (started && state !== 'TOOLS_ONLY' && state !== 'CONSENT') void run('TOOL_COMPLETED', '', code);
  }, [run, started, state]);
  const requestClosing = useCallback(() => { setChips([]); void run('CLOSING', ''); }, [run]);
  const markInserted = useCallback((question: string) => setInserted((previous) => new Set(previous).add(question)), []);
  const dismissHabit = useCallback(() => { setHabit(null); habitDismissed.current = true; }, []);

  const pendingQuestions = Array.from(new Set(messages.flatMap((message) => message.questions ?? [])))
    .filter((question) => !inserted.has(question));

  return { started, state, dailyLimit, messages, chips, typing, habit, inserted, pendingQuestions,
    open, send, toolCompleted, requestClosing, end: reset, markInserted, dismissHabit, clearHabit: () => setHabit(null) };
}

export type Companion = ReturnType<typeof useCompanion>;
