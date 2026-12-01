import type { ReactNode, RefObject } from 'react';
import type { TipTapNode } from './content';

/** Điều khiển vùng viết từ bên ngoài (trợ lý, công cụ dịu). */
export type RichEditorController = {
  /**
   * Chèn một đoạn tại con trỏ (cuối bài nếu chưa đặt con trỏ). `prompt`: câu gợi mở của trợ lý, in nghiêng —
   * mobile chưa có node `promptQuestion` của web nên dùng đoạn văn in nghiêng.
   */
  insertParagraph: (text: string, kind: 'prompt' | 'plain') => void;
  /** Chèn chữ (ví dụ emoji) ngay tại con trỏ, không xuống dòng. */
  insertText: (text: string) => void;
};

export type RichEditorAreaProps = {
  /** Nội dung ban đầu (`contentJson`); `null` là trang trống. Chỉ đọc khi tạo editor: đổi bài thì đổi `key`. */
  initialContent: TipTapNode | null;
  placeholder: string;
  editable: boolean;
  onChange: (doc: TipTapNode) => void;
  /** Các ô phía trên vùng viết (tâm trạng, tiêu đề, nhãn) và phía dưới (đếm ký tự); cuộn cùng nội dung. */
  header: ReactNode;
  footer?: ReactNode;
  controllerRef?: RefObject<RichEditorController | null>;
  /** Mở bảng chèn emoji; chỉ bản chạy trên máy tính (web) có nút này, bản điện thoại dùng emoji của bàn phím. */
  onOpenEmoji?: () => void;
};
