import type { ReactNode } from 'react';
import type { TipTapNode } from './content';

export type RichEditorAreaProps = {
  /** Nội dung ban đầu (`contentJson`); `null` là trang trống. Chỉ đọc khi tạo editor: đổi bài thì đổi `key`. */
  initialContent: TipTapNode | null;
  placeholder: string;
  editable: boolean;
  onChange: (doc: TipTapNode) => void;
  /** Các ô phía trên vùng viết (tâm trạng, tiêu đề, nhãn) và phía dưới (đếm ký tự); cuộn cùng nội dung. */
  header: ReactNode;
  footer?: ReactNode;
};
