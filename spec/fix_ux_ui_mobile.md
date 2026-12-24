# Sửa UX/UI mobile

Trạng thái cập nhật 2026-12-01. Tất cả mục đã có code; chờ merge theo thứ tự #43 → #44 → #45 → #46 → #47 → #48 → #49 → #50.

| Ký hiệu | Nghĩa |
|---|---|
| ✅ | Đã làm, đã thử trên Android emulator và/hoặc Expo web |
| ⚠️ | Đã làm, còn phần chưa kiểm chứng (ghi rõ) |

## 1. Phần tạo mới nhật ký

- ✅ **Yêu cầu:** bỏ khung viền quanh ô viết "Hôm nay có điều gì bạn muốn nhớ?" — vùng viết nằm thẳng trên nền trang. *(PR #45)*
- ✅ **Yêu cầu:** thanh chọn tâm trạng (kéo) đưa lên đầu phần ghi nhật ký như web — thanh pin 5 mức (Rất tệ → Vui), chạm hoặc kéo, đọc được bằng screen reader. *(PR #45)*
- ⚠️ **Lỗi:** mobile không có công cụ, trợ lý tự vấn — đã có nút **Trợ lý tự vấn** và **Công cụ dịu** trên editor: trò chuyện, chèn câu hỏi gợi mở, gợi ý tiêu đề, thở 2 phút, âm thanh dịu, viết xả. *(PR #48)*
  - Chưa thử trên thiết bị: trường hợp nguy cơ (`SAFETY_FLOW`), thiếu quyền AI, trợ lý tạm nghỉ, nhận gợi ý thói quen.
  - Khác web: mobile không có nút cấp quyền "Xử lý bằng AI" (hướng dẫn bật trên web); câu hỏi gợi mở chèn thành đoạn in nghiêng.
- ⚠️ **Lỗi:** không có TipTap — editor rich text bằng tentap (TipTap trong WebView, chạy được trong Expo Go): đậm, nghiêng, gạch chân, gạch ngang, đề mục, danh sách, trích dẫn, hoàn tác. Chi tiết bài hiển thị đúng định dạng. *(PR #47)*
  - Bài có ảnh hoặc câu gợi mở của trợ lý (từ web) chỉ xem được trên mobile, sửa trên web để không mất nội dung.
  - Chưa làm: chèn ảnh trong bài. Chưa bấm Lưu thật từ editor mới; chưa thử iOS.
- ✅ **Lỗi:** không có tạo tag — chọn nhãn có sẵn hoặc tạo nhãn mới ngay khi viết. *(PR #45)*

## 2. Phần nav chưa hợp lý

- ✅ **Yêu cầu:** gộp lịch và danh sách nhật ký — bỏ tab Lịch; icon lịch trên thanh tìm kiếm mở lịch tháng, chọn ngày thì lọc danh sách (có chip bỏ lọc). *(PR #45)*

## 3. Phần tổng quan còn thiếu

- ✅ Tách **Tổng quan** và **Góc thấu hiểu** thành 2 tab như web (tab: Nhật ký · Tổng quan · Góc thấu hiểu · Tôi). *(PR #45)*
- ✅ Thêm linh vật của web — 4 linh vật × 5 biểu cảm ở Tổng quan và Góc thấu hiểu, chọn/ẩn ở tab Tôi; hình và chuyển động lấy đúng từ component web. *(PR #46; linh vật Máy Game cần PR #43)*
- ✅ Giao diện mục tiêu: tạo/sửa mục tiêu bằng **pop-up**; thêm phần **thói quen** (mẫu có sẵn, chỉ tiêu, đơn vị, mỗi ngày hoặc theo ngày trong tuần) và thẻ theo dõi thói quen trong tuần. *(PR #45)*

## 5. Bổ sung 1/12/2026 *(PR #50)*

- ✅ **Web:** bảng chọn emoji trên trang viết `my-app-web` (nút "Emoji" trên thanh công cụ; Esc hoặc nút đóng để tắt). Đã thử trên máy tính và màn hình hẹp: emoji chèn đúng tại con trỏ. Có test `tests/journal-editor-emoji.spec.ts` (chưa chạy vì test tạo tài khoản mới).
- ✅ **Mobile — chuỗi lửa:** huy hiệu lửa "N ngày viết liên tục" dưới lời chào ở tab Nhật ký (chuỗi 0 thì mời viết hôm nay), giống huy hiệu trên thanh điều hướng web.
- ⚠️ **Mobile — điểm danh (check-in):** thẻ "Check-in hôm nay" ở đầu tab Tổng quan; pop-up gồm cảm xúc, áp lực, năng lượng, giấc ngủ, 16 hoạt động như web, ghi chú; đã check-in thì hiện tóm tắt và nút Sửa. Chưa bấm Lưu thật (tránh ghi vào database dùng chung).

## Spec đã cập nhật

UC-04, UC-07, UC-08, UC-09, UC-10, UC-15, UC-16, `04-checkin`, `05-ai-analysis`, `09-selfcare`, `10-companion`.

## 4. Lỗi mới phát hiện (10:14 ngày 1/12/2026) — đã sửa *(PR #49)*

- ✅ **Yêu cầu:** công cụ là vòng tròn nhỏ lơ lửng gần cuối màn hình (không đụng TipTap), bấm vào có 2 lựa chọn **Công cụ dịu** và **Hỏi AI** — nút tròn góc phải dưới, luôn nằm trên thanh định dạng và trên bàn phím; bỏ 2 icon trên thanh trên cùng.
- ✅ Thanh "Cảm xúc hôm nay" thấp còn một nửa (22), vùng chạm vẫn đủ lớn để kéo.
- ✅ Bỏ phần nhãn hiện sẵn; nhãn đã gắn có ✕ để **gỡ khỏi bài** (đã chốt: không xóa nhãn khỏi tài khoản). "+ Nhãn" mở ô gõ, gợi ý nhãn có sẵn không phân biệt dấu (gõ "suc" ra "Sức khỏe") hoặc tạo nhãn mới.
- ✅ Icon cho journal editor (đã chốt: **emoji trên `my-app-web`**) — app mobile **không có bảng emoji** (dùng emoji của bàn phím); trang web có nút **Emoji** trên thanh công cụ trang viết, mở hộp chọn 5 nhóm, chèn tại con trỏ. *(PR #50)*
- ✅ Dấu ✕ dưới ô tìm kiếm khi chọn lịch — bỏ chip bên dưới; ngày đang lọc hiện **trong ô tìm kiếm**, nút ✕ của ô tìm kiếm bỏ lọc.
- ✅ Chi tiết bài: bỏ khung vàng; thứ tự ngày → tiêu đề → tâm trạng → **nhãn đã gắn** → nội dung; bỏ tạo/gắn nhãn (chỉ gắn khi sửa). "Gợi ý nhìn lại" là phân tích AI của bài sau khi lưu (web có ở chi tiết bài trong Lịch sử & lịch) — đã chốt **làm gọn**: mục thu gọn "MyLog nhận ra trong bài này" ở cuối bài.
- ✅ Linh vật hai tab khác nội dung: **Tổng quan** nói số liệu (số bài, cảm xúc chọn nhiều nhất 7 ngày, chuỗi ngày viết); **Góc thấu hiểu** nói điều AI nhận ra (sắc thái nổi bật trong lời viết 30 ngày; chưa có phân tích thì nói rõ).
- ✅ Thứ tự tab: Tổng quan · Nhật ký · Góc thấu hiểu · Tôi; đăng nhập xong vẫn vào **Nhật ký** (đã chốt).

Kiểm tra: `tsc`, `expo lint`, `expo export --platform android`; Android emulator (từng mục ở trên); Playwright trên Expo web không lỗi JS. Không bấm Lưu bài (tránh ghi vào database dùng chung).
