import type { ReactNode, RefObject } from 'react';
import type { TipTapNode } from './content';

/** Điều khiển vùng viết từ bên ngoài (trợ lý, công cụ dịu). */
export type RichEditorController = {
  /**
   * Chèn một đoạn tại con trỏ (cuối bài nếu chưa đặt con trỏ). `prompt`: câu gợi mở của trợ lý, in nghiêng —
   * mobile chưa có node `promptQuestion` của web nên dùng đoạn văn in nghiêng.
   */
  insertParagraph: (text: string, kind: 'prompt' | 'plain') => void;
  /** Chèn ảnh đã tải lên tại con trỏ (`src` mang mã ảnh, xem `images.ts`). Bản web văn bản thuần không có. */
  insertImage?: (src: string) => void;
};

export type RichEditorAreaProps = {
  /** Nội dung ban đầu (`contentJson`); `null` là trang trống. Chỉ đọc khi tạo editor: đổi bài thì đổi `key`. */
  initialContent: TipTapNode | null;
  placeholder: string;
  editable: boolean;
  onChange: (doc: TipTapNode) => void;
  /** Các ô phía trên trang giấy (thông báo, tâm trạng); `pageHeader` là phần đầu trong trang (tiêu đề, nhãn); `footer` là phần cuối (đếm ký tự). Tất cả cuộn cùng nội dung. */
  header: ReactNode;
  pageHeader: ReactNode;
  footer?: ReactNode;
  controllerRef?: RefObject<RichEditorController | null>;
  /** Có thì thanh định dạng hiện nút chèn ảnh; màn editor lo chọn, tải lên rồi gọi `insertImage`. */
  onPickImage?: () => void;
  /** Đang tải ảnh: nút chèn ảnh bị khóa. */
  imageBusy?: boolean;
};
