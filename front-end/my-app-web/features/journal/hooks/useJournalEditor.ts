'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useJournal } from '../context/JournalContext';
import { useAccount } from '@/features/user';
import { useToast } from '@/providers/ToastProvider';
import type { JournalEmotion } from '@/types';
import { JOURNAL_EMOTIONS, normalizeJournalEmotion } from '../utils/journal-emotions';
import { JournalTipTapEditorRef } from '../components/JournalTipTapEditor';
import { prepareContent, getOrCreateTagIds } from '../api/client';
import { journalEditorFieldsSchema } from '../schemas/journal-editor-fields';

/** Trang mới: mọi chỉ số để trống cho tới khi người dùng tự chọn. */
const EMPTY_BASELINE = JSON.stringify(['', '', null, null, null, null, null, []]);
const DRAFT_VERSION = 2;
/** Những gì bài đang sửa đã có trên máy chủ: bỏ tâm trạng phải gửi `""`, còn chỉ số đã lưu thì chỉ đổi được. */
const NOTHING_SAVED = { emotion: false, stress: false, energy: false, sleep: false };

export function useJournalEditor() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('id');
  const { addEntry, updateEntry, loadEntry, streakCount, draftStorageKey, registerJournalLeaveCheck } = useJournal();
  const { userProfile } = useAccount();
  const { showToast } = useToast();

  const editorRef = useRef<JournalTipTapEditorRef>(null);

  const [isEditMode, setIsEditMode] = useState(false);
  const [existingDate, setExistingDate] = useState<string | null>(null);
  const [rowVersion, setRowVersion] = useState<number | null>(null);
  const [loadedEntryId, setLoadedEntryId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [createKey, setCreateKey] = useState(() => crypto.randomUUID());

  // Core Journal State
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [selectedEmotion, setSelectedEmotion] = useState<JournalEmotion | null>(null);
  const [moodScore, setMoodScore] = useState<number | null>(null);
  const [stressScore, setStressScore] = useState<number | null>(null);
  const [energyScore, setEnergyScore] = useState<number | null>(null);
  const [sleepHours, setSleepHours] = useState<number | null>(null);
  const [savedMetrics, setSavedMetrics] = useState(NOTHING_SAVED);
  const [showDetailedMetrics, setShowDetailedMetrics] = useState(false);

  // Topics & Tags
  const [topics, setTopics] = useState<string[]>([]);
  const baselineRef = useRef(EMPTY_BASELINE);
  const currentSnapshot = JSON.stringify([title, content, selectedEmotion, moodScore, stressScore, energyScore, sleepHours, topics]);

  useEffect(() => {
    registerJournalLeaveCheck(() => currentSnapshot !== baselineRef.current);
    return () => registerJournalLeaveCheck(null);
  }, [currentSnapshot, registerJournalLeaveCheck]);
  const [showAddTopicModal, setShowAddTopicModal] = useState(false);

  // Insert image modal state
  const [showImageModal, setShowImageModal] = useState(false);

  // Writing Prompts
  const [isToolsOpen, setIsToolsOpen] = useState(false);

  // Safety Crisis Modal
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState(false);
  const [safetySaved, setSafetySaved] = useState(false);
  const [detectedCrisisKeywords, setDetectedCrisisKeywords] = useState<string[]>([]);


  // Reset to clean new entry
  const handleResetToNewEntry = () => {
    baselineRef.current = EMPTY_BASELINE;
    setIsEditMode(false);
    setLoadedEntryId(null);
    setRowVersion(null);
    setExistingDate(null);
    setTitle('');
    setContent('');
    setSelectedEmotion(null);
    setMoodScore(null);
    setStressScore(null);
    setEnergyScore(null);
    setSleepHours(null);
    setSavedMetrics(NOTHING_SAVED);
    setTopics([]);
    router.push('/journal-editor');
    showToast({
      title: 'Đã mở trang sổ mới',
      message: 'Một trang giấy trắng tinh khôi cho suy nghĩ hôm nay.',
      type: 'info',
    });
  };

  // Load existing entry for editing or draft for new entry
  useEffect(() => {
    if (editId) {
      let active = true;
      void loadEntry(editId).then((existing) => {
        if (!active) return;
        setIsEditMode(true);
        setRowVersion(existing.rowVersion ?? null);
        setLoadedEntryId(editId);
        setExistingDate(existing.date);
        baselineRef.current = JSON.stringify([
          existing.title, existing.content, existing.emotion ?? null, existing.moodScore,
          existing.stressScore, existing.energyScore, existing.sleepHours, existing.tags || [],
        ]);
        setTitle(existing.title);
        setContent(existing.content);
        setSelectedEmotion(existing.emotion ?? null);
        setMoodScore(existing.moodScore);
        setStressScore(existing.stressScore);
        setEnergyScore(existing.energyScore);
        setSleepHours(existing.sleepHours);
        setSavedMetrics({ emotion: !!existing.emotion, stress: existing.stressScore !== null,
          energy: existing.energyScore !== null, sleep: existing.sleepHours !== null });
        setTopics(existing.tags || []);
      }).catch((error) => {
        if (active) showToast({ title: 'Không thể mở bài viết', message: error instanceof Error ? error.message : 'Vui lòng thử lại.', type: 'error' });
      });
      return () => { active = false; };
    } else {
      const timer = setTimeout(() => {
      setIsEditMode(false);
      setLoadedEntryId(null);
      setRowVersion(null);
      setExistingDate(null);
      baselineRef.current = EMPTY_BASELINE;
      setTitle('');
      setContent('');
      setSelectedEmotion(null);
      setMoodScore(null);
      setStressScore(null);
      setEnergyScore(null);
      setSleepHours(null);
      setSavedMetrics(NOTHING_SAVED);
      setTopics([]);
      try {
        const draft = localStorage.getItem(draftStorageKey);
        if (draft) {
          const parsed = JSON.parse(draft);
          if (parsed.title) setTitle(parsed.title);
          if (parsed.content) setContent(parsed.content);
          // Bản nháp cũ luôn chứa các số điền sẵn (Vui 8, 3, 7.5, 7.5), nên không coi chúng là người dùng đã chọn.
          const chosen = (value: unknown, oldDefault: number): value is number =>
            typeof value === 'number' && (parsed.v === DRAFT_VERSION || value !== oldDefault);
          const restoredEmotion = normalizeJournalEmotion(parsed.emotion);
          if (restoredEmotion && (parsed.v === DRAFT_VERSION || restoredEmotion !== 'happy')) {
            setSelectedEmotion(restoredEmotion);
            setMoodScore(typeof parsed.moodScore === 'number' ? parsed.moodScore : JOURNAL_EMOTIONS[restoredEmotion].score);
          }
          if (chosen(parsed.stressScore, 3)) setStressScore(parsed.stressScore);
          if (chosen(parsed.energyScore, 7.5)) setEnergyScore(parsed.energyScore);
          if (chosen(parsed.sleepHours, 7.5)) setSleepHours(parsed.sleepHours);
          if (parsed.topics) setTopics(parsed.topics);
        }
      }
      catch (error) {
        console.error('Error occurred while restoring draft:', error);
      }
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [editId, loadEntry, draftStorageKey, showToast]);

  // Local Autosave (quiet)
  useEffect(() => {
    if (isEditMode) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({ v: DRAFT_VERSION, title, content, moodScore, emotion: selectedEmotion, stressScore, energyScore, sleepHours, topics })
        );
      } catch (e) {
        console.error('Draft save error:', e);
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [title, content, moodScore, selectedEmotion, stressScore, energyScore, sleepHours, topics, isEditMode, draftStorageKey]);

  // Save entry
  const executeSave = async () => {
    if (isSaving) return;
    if (editId && loadedEntryId !== editId) return;
    const plainText = editorRef.current ? editorRef.current.getText() : content.replace(/<[^>]*>/g, '');
    if (!plainText.trim()) {
      showToast({
        title: 'Chưa có nội dung!',
        message: 'Vui lòng viết vài dòng cảm nhận trước khi cất sổ nhé.',
        type: 'error',
      });
      return;
    }

    const editorContent = editorRef.current?.getJSON();
    if (!editorContent) return;
    let contentJson;
    try { contentJson = prepareContent(editorContent); }
    catch (error) {
      showToast({ title: 'Chưa thể lưu nội dung này', message: error instanceof Error ? error.message : 'Kiểu nội dung chưa được hỗ trợ.', type: 'error' });
      return;
    }
    if (!journalEditorFieldsSchema.safeParse({ title, topics }).success) {
      showToast({ title: 'Thông tin quá dài', message: 'Tiêu đề tối đa 160 ký tự; mỗi bài tối đa 20 tag, mỗi tag tối đa 40 ký tự.', type: 'error' });
      return;
    }

    setIsSaving(true);
    try {
      const tagIds = await getOrCreateTagIds(topics);
      const body = {
        title: title.trim() || 'Trang nhật ký không tên', contentJson,
        timezone: userProfile.timezone,
        // Chỉ gửi những gì người dùng đã chọn: bài mới để trống, bài đang sửa giữ nguyên giá trị trên máy chủ.
        ...(selectedEmotion
          ? { moodCode: selectedEmotion === 'very_bad' ? 'very-bad' : selectedEmotion, ...(moodScore !== null ? { moodScore } : {}) }
          : savedMetrics.emotion ? { moodCode: '' } : {}),
        ...(stressScore !== null ? { stressScore } : {}),
        ...(energyScore !== null ? { energyScore } : {}),
        ...(sleepHours !== null ? { sleepMinutes: Math.round(sleepHours * 60) } : {}),
        tagIds,
      };
      let saved;
      if (isEditMode && editId) {
        if (rowVersion === null) throw new Error('Chưa tải phiên bản bài viết. Vui lòng mở lại bài.');
        saved = await updateEntry(editId, body, rowVersion);
        setRowVersion(saved.rowVersion ?? null);
        setSavedMetrics({ emotion: !!selectedEmotion, stress: stressScore !== null, energy: energyScore !== null, sleep: sleepHours !== null });
      } else {
        saved = await addEntry(body, createKey);
      }
      baselineRef.current = currentSnapshot;
      if (!isEditMode) {
        try { localStorage.removeItem(draftStorageKey); } catch { /* The entry is already saved on the server. */ }
        setCreateKey(crypto.randomUUID());
      }
      try {
        await loadEntry(saved.id);
      } catch {
        showToast({ title: 'Đã lưu bài viết', message: 'Bài đã được lưu trên máy chủ nhưng chưa tải lại được. Bạn có thể mở lại từ lịch sử.', type: 'info' });
      }
      if (saved.riskLevel === 'HIGH' || saved.riskLevel === 'CRITICAL') {
        setDetectedCrisisKeywords([]);
        setSafetySaved(true);
        setIsSafetyModalOpen(true);
      }
      showToast({ title: 'Đã lưu trang nhật ký', message: 'Bài viết đã được lưu trên máy chủ.', type: 'success' });
      if (saved.riskLevel !== 'HIGH' && saved.riskLevel !== 'CRITICAL') router.push('/history-calendar');
    } catch (error) {
      showToast({ title: 'Chưa thể lưu bài viết', message: error instanceof Error ? error.message : 'Vui lòng thử lại.', type: 'error' });
    } finally { setIsSaving(false); }
  };

  const plainTextContent = content.replace(/<[^>]*>/g, '');
  const wordCount = plainTextContent.trim() ? plainTextContent.trim().split(/\s+/).filter(Boolean).length : 0;

  return {
    editorRef,
    isEditMode,
    editId,
    rowVersion,
    loadedEntryId,
    isSaving,
    existingDate,
    title,
    setTitle,
    content,
    setContent,
    selectedEmotion,
    setSelectedEmotion,
    moodScore,
    setMoodScore,
    stressScore,
    setStressScore,
    energyScore,
    setEnergyScore,
    sleepHours,
    setSleepHours,
    savedMetrics,
    showDetailedMetrics,
    setShowDetailedMetrics,
    topics,
    setTopics,
    showAddTopicModal,
    setShowAddTopicModal,
    showImageModal,
    setShowImageModal,
    isToolsOpen,
    setIsToolsOpen,
    isSafetyModalOpen,
    safetySaved,
    setIsSafetyModalOpen,
    detectedCrisisKeywords,
    handleResetToNewEntry,
    executeSave,
    wordCount,
    router,
    streakCount,
  };
}

