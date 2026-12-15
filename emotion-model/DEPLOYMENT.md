# Triển khai model cảm xúc `xlmr-v2-int8`

Hồ sơ cho artifact đã duyệt nằm cạnh model trong `runs/xlmr-v2/onnx/approval.json`.
Backend mặc định dùng cấu hình hiện tại cho tới khi người vận hành bật endpoint classifier trên worker.
Phần này đi cùng [runbook staging của backend](../backend/docs/M8_RELEASE_RUNBOOK.md) và [spec phân tích](../spec/05-ai-analysis.md).

## Chuẩn bị bản phát hành

Chạy từ gốc repo:

```powershell
python emotion-model/package_release.py
docker build --platform linux/amd64 -f emotion-model/runs/releases/xlmr-v2-int8/image-context/Dockerfile.serve -t mylog-emotion:xlmr-v2-int8-local emotion-model/runs/releases/xlmr-v2-int8/image-context
```

Gói nằm tại `emotion-model/runs/releases/xlmr-v2-int8/`. `release-manifest.json`
ghi hash gói nén, file model, hồ sơ duyệt, tokenizer và nội dung dùng để build image.
Image chỉ chứa service và runtime. Gói model gồm bốn file được liệt kê trong manifest.
Chọn kiến trúc image theo máy triển khai, ví dụ `linux/amd64` cho máy x86-64.
Đưa model và image vào kênh lưu trữ riêng của môi trường sau khi xác nhận đích và chi phí.

## Triển khai staging

1. Xác định môi trường staging hiện có, registry nội bộ, kiến trúc CPU, worker sẽ bật và người phụ trách. Nếu cần cấp máy, registry hoặc DNS mới, chốt chi phí trước.
2. Kiểm tra backend staging đã chạy V26. Nếu chưa, áp dụng migration qua quy trình Flyway trong runbook backend.
3. Chạy service trong mạng nội bộ, mount thư mục model chỉ đọc và đặt TLS trước service. Tiêm `MYLOG_EMOTION_MODEL_DIR` và `MYLOG_EMOTION_CLASSIFIER_TOKEN` vào service. Dự trù khoảng 600 MB RAM rồi đo trên máy staging.
4. Thử endpoint bằng bài synthetic. Xác thực thành công phải trả `version = xlmr-v2-int8`. Token sai phải trả `401`. Kiểm tra phiên bản, hash, thời gian phản hồi và mức dùng bộ nhớ. Nếu service chưa nạp được artifact, dừng trước khi đổi cấu hình worker.
5. Bật `MYLOG_EMOTION_CLASSIFIER_URL=https://<endpoint-noi-bo>/classify` và cùng token trên một worker staging. Dùng adapter phản chiếu giả lập trong stack synthetic nếu môi trường hỗ trợ. `LOCAL_FAKE` là adapter kiểm thử. Kiểm tra profile và cấu hình staging trước khi chạy. Với provider thật, xác nhận phí và điều kiện dữ liệu trước lượt gọi.
6. Lưu một bài synthetic trong app. Xác nhận safety cho phép, job chạy xong, PostgreSQL lưu `emotion_model_version = xlmr-v2-int8` và web cùng app native hiển thị nhãn đúng với API. Thử thêm bài trung tính, bài dài và service mất kết nối để kiểm tra retry.
7. Thử rollback bằng cách bỏ URL trên worker và khởi động lại. Trong môi trường kiểm thử, xác nhận đường gọi classifier nội bộ tắt và hành vi mặc định quay lại. Các kết quả đã lưu vẫn giữ phiên bản model cũ.

Ghi lại ngày chạy, image digest, artifact hash, trạng thái từng ca và số liệu
latency/RAM trong biên bản staging. Tránh đưa token, credential hoặc nội dung nhật ký vào biên bản.

## Bật ở môi trường thật

Người vận hành xem biên bản staging và xác nhận thời điểm bật. Sau đó triển khai cùng
image và artifact đã kiểm chứng, đổi cấu hình worker, theo dõi tỷ lệ lỗi, timeout,
việc thử lại và tuổi của hàng đợi. Giữ sẵn cách rollback ở bước 7.
Việc bỏ yêu cầu cảm xúc khỏi prompt phản chiếu là thay đổi riêng sau khi service ổn định.
