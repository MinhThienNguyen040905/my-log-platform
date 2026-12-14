# Chạy cả chuỗi một lần trong ngày: sinh phần còn thiếu → làm sạch → gán nhãn chéo → chốt chặn → bảng duyệt → báo cáo.
# Mỗi bước chỉ làm phần còn thiếu. Gemini free reset khoảng 15:00 giờ VN, nên chạy sau giờ đó.
#   cd classifier-data; .\run_daily.ps1
# Cần Ollama đang chạy (bge-m3 để loại câu gần trùng, qwen3:4b để gán nhãn chéo khi model free hết lượt).
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot
$env:PYTHONIOENCODING = "utf-8"
New-Item -ItemType Directory -Force out | Out-Null
$log = "out/run-$(Get-Date -Format yyyyMMdd-HHmm).log"
"log: $log"
& {
    python generate.py --task emotion --split holdout
    python generate.py --task emotion --split train --shuffle
    python clean.py --task emotion
    python label.py --task emotion
    python gate.py --task emotion
    python label.py --task emotion --export-only
    python report.py --task emotion
    "=== XONG CHUỖI ==="
} *>&1 | ForEach-Object { $_; "$_" | Out-File -FilePath $log -Append -Encoding utf8 }  # Tee-Object của PS 5.1 ghi UTF-16
