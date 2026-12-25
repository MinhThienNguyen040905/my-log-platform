import { BarChart3, BookOpen, Cpu, HeartHandshake, LayoutDashboard, MessageSquare, ShieldCheck, Users, type LucideIcon } from 'lucide-react';

export interface AdminSection {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Holding one of these opens the section (spec 14-admin §3); empty: `useAdminAccess` decides. */
  anyOf: string[];
}

/** The pages of /admin, in menu order. */
export const ADMIN_SECTIONS = {
  overview: { href: '/admin', label: 'Tổng quan', icon: LayoutDashboard, anyOf: [],
    description: 'Những việc đang chờ bạn và số liệu chung.' },
  users: { href: '/admin/users', label: 'Người dùng', icon: Users, anyOf: ['users:read-metadata'],
    description: 'Chỉ có thông tin tài khoản. Không xem được nhật ký, hồ sơ hay email.' },
  usage: { href: '/admin/usage', label: 'Mức sử dụng', icon: BarChart3, anyOf: ['usage:read'],
    description: 'Số request, token và chi phí AI theo tài khoản.' },
  jobs: { href: '/admin/jobs', label: 'Tác vụ nền', icon: Cpu, anyOf: ['jobs:read'],
    description: 'Những việc hệ thống tự làm phía sau. Bạn chỉ cần để ý mục thất bại hoặc bị kẹt.' },
  feedback: { href: '/admin/feedback', label: 'Góp ý', icon: MessageSquare, anyOf: ['feedback:read'],
    description: 'Nội dung chỉ hiện khi bạn mở từng góp ý.' },
  knowledge: { href: '/admin/knowledge', label: 'Kho kiến thức', icon: BookOpen, anyOf: ['knowledge:write', 'knowledge:review'],
    description: 'Bài viết hỗ trợ, chỉ đến tay người dùng sau khi được duyệt.' },
  safety: { href: '/admin/safety', label: 'Nội dung an toàn', icon: HeartHandshake, anyOf: ['safety:manage'],
    description: 'Nơi người dùng có thể liên hệ khi cần giúp đỡ, và policy cho phép AI chạy.' },
  security: { href: '/admin/security', label: 'Bảo mật', icon: ShieldCheck, anyOf: [],
    description: 'Điện thoại tạo mã và mã khôi phục của riêng bạn.' },
} satisfies Record<string, AdminSection>;

export type AdminSectionId = keyof typeof ADMIN_SECTIONS;
