# Bảng màu theme

Ba theme của web và mobile, người dùng chọn ở Hồ sơ & cài đặt (web) hoặc tab Tôi (mobile) ([UC-04](../spec/02-profile-consent/UC-04-onboarding-profile.md)). Giá trị đang dùng nằm trong `my-app-web/app/globals.css` dưới `[data-theme]`; mobile dùng cùng giá trị trong `my-app-mobile/src/constants/themes.ts`; `tests/themes.test.mjs` báo lỗi khi hai bên lệch nhau. Vườn rêu và Trời đêm được chọn ngày 2026-12-24 từ bản thử "Kệ sách tuần".

- **Giấy mực** (`paper`, mặc định): kệ kem giấy `#F3EBDD`, thanh kệ và chữ mực `#111111`; gáy trắng, xám giấy, kem và đen mực. Giá trị đầy đủ xem `globals.css`.
- **Vườn rêu** (`moss`): Ấm, yên, cùng họ với lime và xanh của mylog.
- **Trời đêm** (`night`): Tĩnh, hợp buổi tối, kệ xanh đêm.

## Phần dùng chung

| Vai trò | Màu |
|---|---|
| Viền, bóng cứng, chữ chính | `#111111` |
| Chữ phụ | `#574F42` |
| Lime: chỉ dùng cho sách mới nhất, nút chính, vệt tô | `#B7FF32` |
| Giấy trong sách | `#FFFAF0` |
| Khung trắng, nút thường | `#FFFFFF` |
| Ghim: đầu / đế | `#FF6B6B` / `#C93F3F` |

## Màu theo theme

| Biến | Dùng cho | Vườn rêu | Trời đêm |
|---|---|---|---|
| `canvas` | Nền trang | `#F6F3EA` | `#F2F5F9` |
| `shelf` | Nền kệ sách | `#2F4F3A` | `#22344F` |
| `on-shelf` | Chữ trên nền kệ | `#FFFAF0` | `#FFFAF0` |
| `shelf-board` | Thanh kệ | `#C9A876` | `#B59B7A` |
| `done` | Đã hoàn thành: ngày thói quen, checkbox, thanh tiến độ | `#A9CB8E` | `#A9C8F5` |
| `task-surface` | Nền khung việc nhỏ | `#F3EBDD` | `#F5E6C4` |
| `table-head` | Đầu bảng so sánh | `#DCE8CF` | `#D6E5FA` |
| `chart-mood` | Đường tâm trạng (nét liền) | `#3E6B35` | `#2559A6` |
| `chart-stress` | Đường áp lực (nét đứt) | `#B4532F` | `#B8562F` |
| `note-1` | Note AI 1 | `#F6E3A1` | `#F8E3A3` |
| `note-2` | Note AI 2 | `#F4CDBC` | `#F7D2C0` |
| `note-3` | Note AI 3, nhãn cảm xúc | `#DCE8CF` | `#D6E5FA` |
| `day-high` | Ngày nổi bật, nhãn chủ đề | `#DCE8CF` | `#D6E5FA` |
| `day-low` | Ngày thấp điểm | `#F4DCD0` | `#F9E2D7` |

Gáy sách xoay vòng theo thứ tự, sau cuốn mới nhất màu lime. Chữ là `#111111`, trừ chỗ ghi khác.

| Gáy | Vườn rêu | Trời đêm |
|---|---|---|
| 1 | `#F3EBDD` | `#A9C8F5` |
| 2 | `#8FB08A` | `#F5E6C4` |
| 3 | `#E9A98F` | `#5F88C9` |
| 4 | `#DCE8CF` | `#D6E5FA` |
| 5 | `#F2D58A` | `#F2B79B` |
| 6 | `#527854` (chữ `#FFFAF0`) | `#88AEE0` |

## CSS

```css
/* Vườn rêu */
[data-theme='moss'] {
  --color-bg-canvas: #F6F3EA;
  --theme-shelf: #2F4F3A;
  --theme-on-shelf: #FFFAF0;
  --theme-shelf-board: #C9A876;
  --theme-done: #A9CB8E;
  --theme-task-surface: #F3EBDD;
  --theme-table-head: #DCE8CF;
  --theme-chart-mood: #3E6B35;
  --theme-chart-stress: #B4532F;
  --theme-note-1: #F6E3A1;
  --theme-note-2: #F4CDBC;
  --theme-note-3: #DCE8CF;
  --theme-day-high: #DCE8CF;
  --theme-day-low: #F4DCD0;
  --theme-book-1: #F3EBDD; --theme-on-book-1: #111111;
  --theme-book-2: #8FB08A; --theme-on-book-2: #111111;
  --theme-book-3: #E9A98F; --theme-on-book-3: #111111;
  --theme-book-4: #DCE8CF; --theme-on-book-4: #111111;
  --theme-book-5: #F2D58A; --theme-on-book-5: #111111;
  --theme-book-6: #527854; --theme-on-book-6: #FFFAF0;
}

/* Trời đêm */
[data-theme='night'] {
  --color-bg-canvas: #F2F5F9;
  --theme-shelf: #22344F;
  --theme-on-shelf: #FFFAF0;
  --theme-shelf-board: #B59B7A;
  --theme-done: #A9C8F5;
  --theme-task-surface: #F5E6C4;
  --theme-table-head: #D6E5FA;
  --theme-chart-mood: #2559A6;
  --theme-chart-stress: #B8562F;
  --theme-note-1: #F8E3A3;
  --theme-note-2: #F7D2C0;
  --theme-note-3: #D6E5FA;
  --theme-day-high: #D6E5FA;
  --theme-day-low: #F9E2D7;
  --theme-book-1: #A9C8F5; --theme-on-book-1: #111111;
  --theme-book-2: #F5E6C4; --theme-on-book-2: #111111;
  --theme-book-3: #5F88C9; --theme-on-book-3: #111111;
  --theme-book-4: #D6E5FA; --theme-on-book-4: #111111;
  --theme-book-5: #F2B79B; --theme-on-book-5: #111111;
  --theme-book-6: #88AEE0; --theme-on-book-6: #111111;
}
```

Màu gáy sách và màu note chỉ để trang trí, không biểu thị tuần tốt hay xấu.
