import { JournalEditor } from '@/features/journal';
import { KeepsakeNotes } from '@/features/keepsakes';

export const metadata = {
  title: 'Soạn thảo nhật ký - MyLog',
  description: 'Không gian viết nhật ký tĩnh lặng và phản chiếu cảm xúc cùng AI',
};

export default function JournalEditorPage() {
  return <JournalEditor notes={<KeepsakeNotes />} />;
}
