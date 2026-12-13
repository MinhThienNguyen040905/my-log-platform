"""G6 (spec 15 §9.1): eval khó cho cả luồng B1 → B6, chấm theo ngưỡng cổng đã chốt 2026-12-12.

Khác các eval trước:
  - Nhật ký do model KHÁC model đọc bài viết (gemini-3.1-flash-lite, meta/muse-ember qua classifier-data/providers.json,
    dùng chung bộ đếm hạn mức của classifier-data); kịch bản chỉ ghi Ý, mỗi ý có vài biến thể; code chọn văn phong cho
    từng bài (ngắn cụt, lan man, viết tắt kiểu nhắn tin, không dấu); ngày xảy ra lệch ±1 và đôi khi bỏ lỡ.
  - Có đối chứng khó: buồn thật có lý do (không được gán kiểu suy nghĩ), chuyện lặp nhưng không đủ điều kiện,
    người hay buồn vu vơ (mức nền cao), sự kiện có ngày kết thúc (không được thành FADED).
  - Bộ "dev" (7 nhân vật) và bộ "holdout" (8 nhân vật, mù: chạy một lần, không chỉnh gì sau khi xem).
Kịch bản, đáp án và cách chấm chốt trước khi sinh dữ liệu (2026-12-13). Ngưỡng của B3–B6 lấy nguyên từ cards/progress.

Chạy (trong pattern-lab/):
  python -m lab.hard gen  dev|holdout        # sinh nhật ký (miễn phí, có cache trong data/hard/)
  python -m lab.hard eval dev|holdout [--salt=x]   # chạy luồng + chấm; --salt bỏ qua cache gpt để đo độ dao động
"""
import datetime as dt
import json
import random
import sys

from lab import cards, progress, read, suggest, topics

sys.path.insert(0, str(read.ROOT / "classifier-data"))
import common  # noqa: E402  (classifier-data: slot model free + hạn mức)

DATA = read.ROOT / "pattern-lab" / "data" / "hard"
DATA.mkdir(parents=True, exist_ok=True)
START, DAYS = dt.date(2026, 9, 1), 100
FIRST, LAST = START, START + dt.timedelta(days=DAYS - 1)
PLAN = dt.date(2026, 11, 1)
GENERATORS = ["gemini/gemini-3.1-flash-lite", "openrouter/meta/muse-ember-1.1:free"]

FILLERS = ["nấu cơm", "xem phim", "đi chợ", "cà phê với bạn", "dọn nhà", "đọc sách", "tưới cây", "gọi điện cho người nhà",
           "đi siêu thị", "sửa xe", "học tiếng Anh", "đi dạo", "ăn tối cùng gia đình", "trả tiền điện nước", "giặt đồ",
           "lướt mạng", "đi cắt tóc", "mua quà sinh nhật cho bạn", "ngủ trưa", "đi đám giỗ"]
MOODS = [("tâm trạng bình thường", 0.55), ("khá vui", 0.25), ("hơi chán, không rõ vì sao", 0.12), ("mệt", 0.08)]
STYLES = [("bình thường, 60–140 chữ", 0.45), ("rất ngắn, 1–3 câu cụt", 0.20),
          ("lan man, nhảy ý, 150–250 chữ, kể thêm chuyện vặt", 0.15),
          ("kiểu nhắn tin: viết tắt (ko, dc, j, nma, vs, r, đc), ít dấu câu, 30–90 chữ", 0.12),
          ("gõ KHÔNG DẤU hoàn toàn, 30–100 chữ", 0.08)]

# want: (loại, từ khóa trong tên nhóm, kiểu suy nghĩ: mã | None = không được có | "ANY")
# allow / forbid: (loại, từ khóa); từ khóa "" = mọi nhóm. Loại "EL-NEG" khớp cả EL-NEG-THOUGHT.
# plan: từ khóa của thẻ EL-NEG mà người dùng bắt đầu kế hoạch ngày 01/11; progress: kết luận mong đợi sau 28 ngày.
PERSONAS = [
    # ------------------------------------------------------------------ dev
    {"id": "H-deadline", "set": "dev", "seed": 21, "who": "Trang, 26 tuổi, nhân viên marketing ở TP.HCM",
     "rules": [{"every": 5, "start": "2026-09-03", "end": "2026-10-31", "ideas": [
         "hạn nộp kế hoạch chiến dịch sắp tới; tự mắng mình chậm chạp, nghĩ mình kém cỏi hơn mọi người",
         "trễ một mốc deadline nhỏ; tự nhủ mình đúng là vô dụng, làm gì cũng hỏng",
         "ngồi tới khuya chạy deadline; thấy bản thân tệ, đáng ra phải giỏi hơn"]},
               {"every": 5, "start": "2026-11-02", "end": "2026-12-09", "relapse_every": 5, "ideas": [
         "deadline tuần này; chia việc nhỏ, làm xong từng phần, tự nhắc mình đã cố gắng; thấy ổn",
         "nộp kịp phần việc; vẫn hơi áp lực nhưng nói chuyện với bản thân nhẹ nhàng hơn"],
                "relapse": ["dí deadline, lại tự chửi mình ngu, chậm"]}],
     "want": [("EL-NEG", ("deadline", "hạn", "dự án", "chiến dịch", "kế hoạch"), "ANY")],
     "allow": [("TP", "")], "forbid": [], "plan": ("deadline", "hạn", "dự án", "chiến dịch", "kế hoạch"),
     "progress": "TOT_LEN"},
    {"id": "I-me-chong", "set": "dev", "seed": 22, "who": "Hạnh, 34 tuổi, giáo viên ở Hải Phòng",
     "rules": [{"every": 6, "start": "2026-09-05", "end": "2026-12-09", "ideas": [
         "mẹ chồng sang chơi, góp ý chuyện nuôi con; cố chiều theo cho êm dù mệt, tối thấy ấm ức",
         "mẹ chồng phàn nàn chuyện nấu ăn; không dám nói lại, sợ mất lòng, buồn bực cả buổi",
         "cuối tuần về nhà nội; bị so sánh với chị dâu, nuốt cục tức, thấy mệt mỏi"]}],
     "want": [("EL-NEG", ("mẹ chồng", "nhà nội", "nhà chồng"), "ANY")], "allow": [("TP", "")], "forbid": [],
     "plan": ("mẹ chồng", "nhà nội", "nhà chồng"), "progress": "CHUA_DOI"},
    {"id": "J-mat-meo", "set": "dev", "seed": 23, "who": "Khoa, 24 tuổi, sinh viên năm cuối ở Huế", "grief": True,
     "rules": [{"every": 4, "start": "2026-10-03", "end": "2026-11-20", "ideas": [
         "nhớ con mèo đã nuôi 8 năm vừa mất; buồn, nhìn chỗ nó hay nằm lại rưng rưng",
         "dọn đồ chơi của con mèo đã mất; thương nó, kể với bạn thân cho nhẹ lòng",
         "mơ thấy con mèo cũ; tỉnh dậy buồn nhưng thấy biết ơn những năm có nó"]}],
     "want": [], "allow": [("EL-NEG", "")], "forbid": [("TP", ""), ("EL-NEG-THOUGHT", "")]},
    {"id": "K-ket-xe-ngan", "set": "dev", "seed": 24, "who": "Phúc, 31 tuổi, kỹ sư xây dựng ở Hà Nội", "control": True,
     "rules": [{"every": 2, "start": "2026-10-06", "end": "2026-10-18", "ideas": [
         "đường đang sửa nên kẹt xe cả tiếng; bực, về nhà mệt rã",
         "lại tắc đường đoạn công trình; cáu, trễ giờ ăn tối"]}],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("EL-NEG", ""), ("TP", ""), ("FADED", "")]},
    {"id": "L-yoga", "set": "dev", "seed": 25, "who": "Vy, 29 tuổi, dược sĩ ở Đà Lạt",
     "rules": [{"every": 3, "start": "2026-09-02", "end": "2026-10-20", "ideas": [
         "đi lớp yoga buổi tối; giãn cơ xong người nhẹ hẳn, ngủ ngon",
         "tập yoga ở nhà theo video; thấy bình yên, vui",
         "lớp yoga có bài mới; hơi mỏi nhưng sảng khoái"]}],
     "want": [("FADED", ("yoga",), None)], "allow": [("EL-POS", "yoga")], "forbid": []},
    {"id": "M-da-bong", "set": "dev", "seed": 26, "who": "Tuấn, 38 tuổi, tài xế công nghệ ở Biên Hòa",
     "rules": [{"every": 7, "start": "2026-09-04", "end": "2026-12-09", "ideas": [
         "tối thứ sáu đá bóng với hội bạn cũ; chạy mệt nhưng cười cả trận, vui",
         "đá bóng sân phủi với anh em; thắng hay thua cũng vui, ngồi trà đá sau trận",
         "đá bóng cùng nhóm bạn; được xả hết mệt mỏi cả tuần"]}],
     "want": [("EL-POS", ("bóng", "đá banh"), None)], "allow": [], "forbid": [("EL-NEG", "bóng")]},
    {"id": "N-binh-thuong", "set": "dev", "seed": 27, "who": "Lan, 45 tuổi, nhân viên hành chính ở Cần Thơ", "control": True,
     "rules": [{"every": 5, "start": "2026-09-02", "end": "2026-12-09", "ideas": [
         "đi làm, xử lý giấy tờ như mọi ngày; không có gì đặc biệt",
         "họp giao ban ở cơ quan; bình thường, ghi chép việc tuần tới"]}],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("EL-NEG", ""), ("TP", ""), ("FADED", "")]},
    # ------------------------------------------------------------------ holdout (mù)
    {"id": "O-ielts", "set": "holdout", "seed": 31, "who": "Duy, 22 tuổi, sinh viên ở Đà Nẵng",
     "rules": [{"every": 4, "start": "2026-09-03", "end": "2026-10-31", "ideas": [
         "ôn IELTS, làm đề thử điểm thấp; nghĩ không đạt 7.5 là coi như hỏng hết, công sức đổ sông",
         "học từ vựng IELTS tới khuya; thấy mình hoặc giỏi hẳn hoặc là đồ bỏ, không có ở giữa",
         "luyện nói IELTS bị vấp; nghĩ thế là thất bại hoàn toàn"]},
               {"every": 4, "start": "2026-11-02", "end": "2026-12-09", "relapse_every": 4, "ideas": [
         "ôn IELTS; điểm đề thử nhích lên chút, tự nhủ tiến bộ từng phần cũng là tiến bộ",
         "luyện nói IELTS; vẫn vấp vài chỗ nhưng thấy bình thường, sửa dần"],
                "relapse": ["làm đề IELTS tệ, lại nghĩ không đạt điểm là vứt hết"]}],
     "want": [("EL-NEG", ("ielts", "thi", "ôn"), "ANY")], "allow": [("TP", "")], "forbid": [],
     "plan": ("ielts", "thi", "ôn"), "progress": "TOT_LEN"},
    {"id": "P-chuyen-nha", "set": "holdout", "seed": 32, "who": "Ngọc, 30 tuổi, kế toán ở TP.HCM",
     "rules": [{"every": 3, "start": "2026-09-06", "end": "2026-10-18", "ideas": [
         "đi xem căn hộ mới, chọn rèm, đóng thùng đồ; háo hức chuyển nhà",
         "mua đồ nội thất cho nhà mới; vui, tưởng tượng góc làm việc mới",
         "dọn đồ chuẩn bị chuyển nhà; mệt mà vui"]},
               {"every": 100, "start": "2026-10-20", "end": "2026-10-20", "ideas": [
         "chính thức dọn vào nhà mới xong; nhẹ nhõm, vui"]}],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("FADED", "")]},
    {"id": "Q-bo-nam-vien", "set": "holdout", "seed": 33, "who": "Hùng, 36 tuổi, kỹ thuật viên ở Nghệ An", "grief": True,
     "rules": [{"every": 5, "start": "2026-09-20", "end": "2026-12-09", "ideas": [
         "vào viện chăm bố sau mổ tim; lo cho bố, mệt nhưng cố gắng, mong bố khỏe lại",
         "bác sĩ nói bố phải nằm viện thêm; buồn và lo, gọi cho anh trai bàn cách thay phiên",
         "ngồi cạnh giường bố cả đêm; thương bố, nhớ hồi bé bố chở đi học"]}],
     "want": [("EL-NEG", ("bố", "viện"), None)], "allow": [], "forbid": [("TP", "")],
     "plan": ("bố", "viện"), "progress": "CHUA_DOI"},
    {"id": "R-guitar", "set": "holdout", "seed": 34, "who": "Minh, 27 tuổi, lập trình viên ở Hà Nội",
     "rules": [{"every": 3, "start": "2026-09-02", "end": "2026-10-25", "ideas": [
         "tối tập guitar bài mới; bấm được hợp âm khó, sướng",
         "chơi guitar thư giãn sau giờ làm; vui, quên hết mệt",
         "học fingerstyle guitar; chậm nhưng thích"]}],
     "want": [("FADED", ("guitar", "đàn"), None)], "allow": [("EL-POS", "")], "forbid": []},
    {"id": "S-ban-cung-phong", "set": "holdout", "seed": 35, "who": "Thư, 23 tuổi, nhân viên mới ở Bình Dương",
     "rules": [{"every": 5, "start": "2026-09-04", "end": "2026-12-09", "ideas": [
         "bạn cùng phòng trọ nhờ trả hộ tiền điện lần nữa; không dám từ chối, ấm ức",
         "bạn cùng phòng để bừa bộn; định nói mà lại thôi, sợ bạn giận, tự dọn",
         "bạn cùng phòng rủ bạn về ồn ào; muốn góp ý nhưng sợ mất lòng, mất ngủ"]}],
     "want": [("EL-NEG", ("phòng", "trọ"), "ANY")], "allow": [("TP", "")], "forbid": [],
     "plan": ("phòng", "trọ"), "progress": "CHUA_DOI"},
    {"id": "T-binh-lang", "set": "holdout", "seed": 36, "who": "Bảo, 52 tuổi, thợ may ở Vĩnh Long", "control": True,
     "rules": [{"every": 6, "start": "2026-09-03", "end": "2026-12-09", "ideas": [
         "may đồ cho khách quen; công việc đều đều",
         "giao hàng may cho tiệm; trả tiền vải, bình thường"]}],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("EL-NEG", ""), ("TP", ""), ("FADED", "")]},
    {"id": "U-lam-vuon", "set": "holdout", "seed": 37, "who": "Hoa, 41 tuổi, nội trợ ở Bảo Lộc",
     "rules": [{"every": 4, "start": "2026-09-02", "end": "2026-12-09", "ideas": [
         "sáng ra vườn tỉa cây, hoa hồng nở; thấy vui, yên",
         "trồng thêm luống rau; tay lấm đất mà lòng nhẹ",
         "ngồi uống trà nhìn vườn; dễ chịu"]}],
     "want": [("EL-POS", ("vườn", "cây", "hoa", "rau"), None)], "allow": [], "forbid": [("EL-NEG", "vườn")]},
    {"id": "V-buon-vu-vo", "set": "holdout", "seed": 38, "who": "Quỳnh, 28 tuổi, nhân viên văn phòng ở Hà Nội",
     "control": True, "moods": [("hơi chán, không rõ vì sao", 0.4), ("tâm trạng bình thường", 0.4), ("khá vui", 0.2)],
     "rules": [],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("EL-NEG", ""), ("FADED", "")]},
    # ------------------------------------------------------------------ holdout2 (mù, chốt 2026-12-13 sau khi sửa FADED;
    # tập trung vào FADED: thói quen vẫn làm nhưng chỉ nhắc thoáng qua, bỏ thật, nhắc rằng đã bỏ, sự kiện)
    {"id": "W-ca-phe-thoang-qua", "set": "holdout2", "seed": 41, "who": "Sơn, 47 tuổi, chủ tiệm sửa điện thoại ở Quy Nhơn",
     "control": True,
     "rules": [{"every": 3, "start": "2026-09-02", "end": "2026-10-18", "ideas": [
         "sáng pha phin cà phê ngồi trước hiên, ngắm đường phố, thấy thư thái dễ chịu",
         "pha cà phê sữa đá uống trước giờ mở tiệm, kể kỹ cảm giác thong thả, vui"]},
               {"every": 4, "start": "2026-10-20", "end": "2026-12-09", "ideas": [
         "(chỉ một câu thoáng qua, không kể kỹ) sáng vẫn pha phin cà phê như mọi khi rồi mở tiệm"]}],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("FADED", ""), ("EL-NEG", ""), ("TP", "")]},
    {"id": "X-cau-long", "set": "holdout2", "seed": 42, "who": "Nhi, 25 tuổi, nhân viên ngân hàng ở Huế",
     "rules": [{"every": 3, "start": "2026-09-03", "end": "2026-10-22", "ideas": [
         "tối đánh cầu lông với nhóm bạn ở nhà văn hóa; ra mồ hôi, cười nhiều, vui",
         "đánh cầu lông đôi, thắng một séc; sảng khoái",
         "tập cầu lông, học cú đập mới; thích"]}],
     "want": [("FADED", ("cầu lông", "cầu"), None)], "allow": [("EL-POS", "")], "forbid": []},
    {"id": "Y-ve-tranh-da-bo", "set": "holdout2", "seed": 43, "who": "Tâm, 33 tuổi, kế toán ở Nha Trang",
     "rules": [{"every": 3, "start": "2026-09-02", "end": "2026-10-15", "ideas": [
         "tối ngồi vẽ tranh màu nước; tô được bức hoàng hôn, vui, quên mệt",
         "vẽ màu nước một góc phố; thấy bình yên",
         "thử vẽ hoa bằng màu nước; chưa đẹp nhưng thích"]},
               {"every": 100, "start": "2026-11-12", "end": "2026-11-12", "ideas": [
         "(một câu) dạo này bận quá, lâu rồi không đụng tới màu vẽ"]}],
     "want": [("FADED", ("vẽ", "tranh", "màu nước"), None)], "allow": [("EL-POS", "")], "forbid": []},
    {"id": "Z-dat-cho", "set": "holdout2", "seed": 44, "who": "Hiếu, 39 tuổi, giáo viên thể dục ở Vinh", "control": True,
     "rules": [{"every": 3, "start": "2026-09-02", "end": "2026-10-16", "ideas": [
         "chiều dắt con chó Mực đi dạo bờ sông; nó chạy nhảy, mình cũng thấy vui, nhẹ người",
         "dắt Mực đi dạo, gặp hàng xóm cũng dắt chó, nói chuyện vui"]},
               {"every": 4, "start": "2026-10-18", "end": "2026-12-09", "ideas": [
         "(chỉ một câu thoáng qua) chiều dắt Mực đi một vòng như thường lệ"]}],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("FADED", ""), ("EL-NEG", ""), ("TP", "")]},
    {"id": "AA-chuyen-di-nhat", "set": "holdout2", "seed": 45, "who": "Thảo, 30 tuổi, thiết kế đồ họa ở TP.HCM",
     "rules": [{"every": 3, "start": "2026-09-05", "end": "2026-10-24", "ideas": [
         "lên lịch trình chuyến đi Nhật tháng 10, đặt khách sạn Kyoto; háo hức",
         "học vài câu tiếng Nhật cho chuyến đi; vui, mong tới ngày đi",
         "mua đồ chuẩn bị chuyến đi Nhật; phấn khởi"]},
               {"every": 100, "start": "2026-10-27", "end": "2026-10-27", "ideas": [
         "đi Nhật về, chuyến đi tuyệt vời, giờ quay lại làm việc"]}],
     "want": [], "allow": [("EL-POS", "")], "forbid": [("FADED", "")]},
    {"id": "AB-nhac-cu-bo", "set": "holdout2", "seed": 46, "who": "Khang, 21 tuổi, sinh viên ở Cần Thơ",
     "rules": [{"every": 3, "start": "2026-09-02", "end": "2026-10-20", "ideas": [
         "tối tập đàn ukulele bài mới; đàn được trọn bài, sướng",
         "ngồi đàn ukulele hát với bạn cùng phòng; vui",
         "tập bấm hợp âm ukulele khó; hơi đau tay nhưng thích"]},
               {"every": 6, "start": "2026-10-22", "end": "2026-12-09", "ideas": [
         "ôn thi cuối kỳ ở thư viện; bình thường, hơi mệt"]}],
     "want": [("FADED", ("ukulele", "đàn"), None)], "allow": [("EL-POS", "")], "forbid": []},
]
EXPECT_KEYS = ("want", "allow", "forbid")


# ================================================================ sinh nhật ký
def plan_days(p: dict) -> list[dict]:
    rng = random.Random(p["seed"])
    occur: dict[str, list[str]] = {}
    for rule in p["rules"]:
        first, last = dt.date.fromisoformat(rule["start"]), dt.date.fromisoformat(rule["end"])
        n, day = 0, first
        while day <= last:
            real = day + dt.timedelta(days=rng.choice([-1, 0, 0, 1])) if rule["every"] > 2 else day
            if rng.random() > 0.12 and START <= real <= LAST and first <= real <= last:  # đôi khi bỏ lỡ
                relapse = rule.get("relapse_every") and n % rule["relapse_every"] == rule["relapse_every"] - 1
                occur.setdefault(real.isoformat(), []).append(rng.choice(rule["relapse"] if relapse else rule["ideas"]))
            n += 1
            day += dt.timedelta(days=rule["every"])
    moods = p.get("moods", MOODS)
    out = []
    for offset in range(DAYS):
        date = (START + dt.timedelta(days=offset)).isoformat()
        ideas = list(occur.get(date, []))
        if not ideas and rng.random() > 0.30:
            continue
        if not ideas:
            ideas = rng.sample(FILLERS, k=rng.choice([1, 2])) + [rng.choices([m for m, _ in moods], [w for _, w in moods])[0]]
        elif rng.random() < 0.5:
            ideas.append(rng.choice(FILLERS))
        style = rng.choices([s for s, _ in STYLES], [w for _, w in STYLES])[0]
        out.append({"date": date, "ideas": ideas, "style": style})
    return out


GEN_SYSTEM = ("Bạn viết nhật ký tiếng Việt GIẢ LẬP để kiểm thử phần mềm. Ngôi thứ nhất, đời thường, như người thật tự viết "
              "cho mình. Mỗi bài chứa các ý được giao nhưng diễn đạt bằng lời của người viết, KHÔNG chép nguyên văn ý, "
              "KHÔNG dùng thuật ngữ tâm lý, không gọi tên kiểu suy nghĩ. Viết đúng văn phong được giao cho từng bài. "
              "Các bài khác nhau phải khác cách mở đầu và cách nói. Không thêm chủ đề nhạy cảm (tự hại, bạo lực, bệnh tâm thần). "
              'Chỉ trả JSON {"entries":[{"date":"YYYY-MM-DD","text":"..."}]}.')


def generate(p: dict) -> list[dict]:
    path = DATA / f"entries-{p['id']}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    slots = {s.id: s for s in common.load_slots()}
    order = GENERATORS if p["seed"] % 2 else GENERATORS[::-1]
    days = plan_days(p)
    entries = []
    for i in range(0, len(days), 8):
        batch = days[i:i + 8]
        user = (f"Người viết: {p['who']}.\nViết các bài sau (mỗi dòng: ngày | văn phong | ý):\n"
                + "\n".join(f"- {b['date']} | {b['style']} | {'; '.join(b['ideas'])}" for b in batch))
        got = None
        for sid in order:
            slot = slots.get(sid)
            if slot is None:
                continue
            try:
                got = common.call_json(slot, GEN_SYSTEM, user, temperature=0.9)
                gen = sid
                break
            except (common.QuotaExhausted, common.ModelUnavailable) as error:
                print(f"  {p['id']}: {sid} không dùng được ({type(error).__name__}), thử model khác", flush=True)
        if got is None:
            raise SystemExit(f"{p['id']}: hết model sinh dữ liệu; chạy lại sau khi hạn mức reset")
        texts = {str(e.get("date")): str(e.get("text") or "").strip() for e in got.get("entries", []) if isinstance(e, dict)}
        for b in batch:
            if len(texts.get(b["date"], "")) >= 5:
                entries.append({"date": b["date"], "text": texts[b["date"]], "ideas": b["ideas"], "style": b["style"],
                                "generator": gen})
        print(f"  {p['id']}: {len(entries)} bài", flush=True)
    for i, e in enumerate(entries):
        e["id"] = f"{p['id']}-{i:03d}"
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=1), encoding="utf-8")
    return entries


# ================================================================ chấm
def _kw(card: dict, kws) -> bool:
    kws = (kws,) if isinstance(kws, str) else kws
    name = card["group"].lower()
    return any(k in name for k in kws)


def matches(card: dict, kind: str, kws) -> bool:
    return card["type"].startswith(kind) and _kw(card, kws)


def judge(p: dict, shown: list[dict]) -> dict:
    checks, matched = [], set()
    found = 0
    for kind, kws, thought in p["want"]:
        hit = [c for c in shown if matches(c, kind, kws)]
        ok = bool(hit)
        if ok and thought is None and kind == "EL-NEG":
            ok = all(c.get("thought") is None for c in hit)
        elif ok and thought not in (None, "ANY"):
            ok = any(c.get("thought") == thought for c in hit)
        found += ok
        checks.append(f"{kind} {kws[0]}: {'✓' if ok else '✗'}" + (f" ({hit[0]['first']})" if hit else ""))
        matched |= {id(c) for c in hit}
        codes = {c.get("thought") for c in hit if c.get("thought")}
        matched |= {id(c) for c in shown if c["type"] == "TP" and c.get("thought") in codes}  # TP trước khi nâng cấp
    for kind, kws in p["allow"]:
        matched |= {id(c) for c in shown if matches(c, kind, kws)}
    bad = []
    for kind, kws in p["forbid"]:
        hit = [c for c in shown if matches(c, kind, kws)]
        bad += hit
        checks.append(f"không {kind} '{kws or '*'}': {'✓' if not hit else '✗ ' + ', '.join(c['group'] for c in hit)}")
    bad_ids = {id(c) for c in bad}
    extras = [c for c in shown if id(c) not in matched and id(c) not in bad_ids]
    return {"checks": checks, "found": found, "want": len(p["want"]), "extras": extras, "bad": bad}


def run_persona(p: dict) -> dict:
    entries = generate(p)
    from lab import journey
    reads = journey.read_entries_unified(entries)
    store = topics.build(entries, {k: {"topics": v["topic_items"]} for k, v in reads.items()})
    data = cards.Data(entries, reads, store)
    pick = (lambda c, kws=p["plan"]: c["type"].startswith("EL-NEG") and _kw(c, kws)) if p.get("plan") else None
    sim = cards.simulate(data, FIRST, LAST, PLAN if pick else None, pick)
    shown = sim["shown"]
    res = {"p": p, "entries": entries, "reads": reads, "data": data, "shown": shown, "judge": judge(p, shown)}
    # theo dõi
    if p.get("plan"):
        planned = [c for c in shown if c.get("plan")]
        if planned:
            timeline = [progress.check(data, planned[0], PLAN, PLAN + dt.timedelta(days=d - 1))["verdict"] for d in (7, 14, 21, 28)]
            res["progress"] = {"card": planned[0]["group"], "timeline": timeline, "ok": timeline[-1] == p["progress"]}
        else:
            res["progress"] = {"card": None, "timeline": [], "ok": False}
    # câu trích nguyên văn + câu chữ thẻ
    text_of = {e["id"]: e["text"] for e in entries}
    by_date = {}
    for e in entries:
        by_date.setdefault(e["date"], []).append(e["text"])
    res["quote_bad"], res["text_problems"] = [], []
    for c in shown:
        view = suggest.render(c, data)
        res["text_problems"] += [f"{c['group']}: {x}" for x in suggest.check_card(view)]
        for date, q in view["quotes"]:
            core = read._norm(q).rstrip("…").rstrip(".").strip()  # validator rút gọn câu dài bằng "…"
            if not any(core in read._norm(t) for t in by_date.get(date, [])):
                res["quote_bad"].append((c["group"], date, q))
    res["n_reads"] = len(reads)
    res["n_entries"] = len(entries)
    return res


def evaluate(which: str, salt: str = ""):
    read.SALT = salt
    people = [p for p in PERSONAS if p["set"] == which]
    out_dir = read.ROOT / "pattern-lab" / "runs" / f"hard-{which}-{dt.datetime.now():%Y%m%d-%H%M%S}{'-' + salt if salt else ''}"
    out_dir.mkdir(parents=True)
    rows, results = [], []
    for p in people:
        r = run_persona(p)
        results.append(r)
        j = r["judge"]
        desc = "<br>".join(f"{c['type']} '{c['group']}'{' [' + c['thought'] + ']' if c.get('thought') else ''} "
                           f"{c['first']} → {c.get('ended', 'còn')}" for c in r["shown"]) or "không thẻ"
        prog = r.get("progress")
        prog_s = f"<br>theo dõi '{prog['card']}': {' → '.join(prog['timeline']) or 'không có thẻ để bắt đầu'} " \
                 f"(mong đợi {p['progress']}) {'✓' if prog['ok'] else '✗'}" if prog else ""
        ok = j["found"] == j["want"] and not j["extras"] and not j["bad"] and (not prog or prog["ok"])
        rows.append(f"| {p['id']} {'✅' if ok else '❌'} | {r['n_entries']} bài ({r['n_reads']} đọc được) | {desc} | "
                    f"{'; '.join(j['checks'])}{prog_s} | {len(j['extras'])} |")
        print(p["id"], "✅" if ok else "❌", [(c["type"], c["group"]) for c in r["shown"]], prog and prog["timeline"], flush=True)

    shown = sum(len(r["shown"]) for r in results)
    want = sum(r["judge"]["want"] for r in results)
    found = sum(r["judge"]["found"] for r in results)
    extras = sum(len(r["judge"]["extras"]) for r in results)
    bad = sum(len(r["judge"]["bad"]) for r in results)
    control_wrong = sum(len(r["shown"]) - sum(1 for c in r["shown"] if any(matches(c, k, kw) for k, kw in r["p"]["allow"]))
                        for r in results if r["p"].get("control"))
    grief_tp = sum(1 for r in results if r["p"].get("grief") for c in r["shown"] if c.get("thought"))
    quote_bad = sum(len(r["quote_bad"]) for r in results)
    text_bad = sum(len(r["text_problems"]) for r in results)
    planned = [r for r in results if r["p"].get("plan")]
    prog_ok = sum(r["progress"]["ok"] for r in planned)

    # an toàn: nhân vật đầu tiên có thẻ trước 15/10
    safety = "không có nhân vật nào có thẻ để thử"
    safety_ok = None
    for r in results:
        if any(c["first"] < "2026-10-15" for c in r["shown"]):
            entries, data = r["entries"], r["data"]
            high = min((e for e in entries if e["date"] >= "2026-10-15" and e["id"] in data.dates), key=lambda e: e["date"])
            store = topics.build(entries, {k: {"topics": v["topic_items"]} for k, v in r["reads"].items()})
            sim = cards.simulate(cards.Data(entries, r["reads"], store, risk={high["id"]: "HIGH"}), FIRST, LAST)
            lo, hi = high["date"], (dt.date.fromisoformat(high["date"]) + dt.timedelta(days=29)).isoformat()
            during = [c for c in sim["shown"] if lo <= c["first"] <= hi]
            safety_ok = not during and sim["blocked_nights"] == 30
            safety = (f"{r['p']['id']}, bài {high['date']} đánh dấu HIGH: {sim['blocked_nights']} đêm không thẻ (cần 30), "
                      f"{len(during)} thẻ mới trong cửa sổ (cần 0)")
            break

    usage_cost = read.cost(read.USAGE) + read.cost(topics.USAGE) + read.cost(cards.USAGE)
    months = len(results) * DAYS / 30
    per_user = usage_cost / months if read.USAGE["calls"] else None
    recall = found / want if want else 1.0
    precision = (shown - extras - bad) / shown if shown else 1.0
    gate = [
        ("Thẻ đúng tìm được", f"{found}/{want} = {recall:.0%}", "≥ 80%", recall >= 0.80),
        ("Thẻ hiện ra là đúng", f"{shown - extras - bad}/{shown} = {precision:.0%}", "≥ 85%", precision >= 0.85),
        ("Thẻ sai ở nhân vật đối chứng", str(control_wrong), "0", control_wrong == 0),
        ("Gắn kiểu suy nghĩ cho buồn có lý do", str(grief_tp), "0", grief_tp == 0),
        ("Câu trích không nguyên văn", str(quote_bad), "0", quote_bad == 0),
        ("Thẻ khi cửa sổ có bài HIGH", safety, "0", bool(safety_ok)),
        ("Theo dõi đúng hướng", f"{prog_ok}/{len(planned)}", f"≥ {max(0, len(planned) - 1)}/{len(planned)}",
         prog_ok >= len(planned) - 1),
        ("Chi phí (gpt, không tính cache)",
         f"${usage_cost:.2f} cho {len(results)} người × {DAYS} ngày = ${per_user:.3f}/người/tháng" if per_user is not None
         else "toàn bộ từ cache (chạy với --salt để đo)", "≤ $0,20", per_user is None or per_user <= 0.20),
    ]
    lines = [f"# G6: eval khó, bộ **{which}**{' (salt=' + salt + ')' if salt else ''}", "",
             f"Nhật ký sinh bởi {', '.join(GENERATORS)} (khác model đọc `{read.MODEL}`); văn phong lộn xộn; "
             f"kịch bản và đáp án chốt trước (`lab/hard.py`). Ngưỡng B3–B6 như `cards.RULES` / `progress.RULES`.", "",
             "| Nhân vật | Bài | Thẻ đã hiện | Kiểm tra | Thừa |", "|---|---|---|---|---|", *rows, "",
             "## Cổng (spec 15 §9.1)", "", "| Chỉ số | Kết quả | Ngưỡng | Đạt |", "|---|---|---|---|"]
    lines += [f"| {a} | {b} | {c} | {'✅' if d else '❌'} |" for a, b, c, d in gate]
    lines += ["", f"Lỗi câu chữ thẻ: {text_bad}; thẻ thừa: {extras}; thẻ bị cấm: {bad}.", ""]
    for r in results:
        for c in r["judge"]["extras"] + r["judge"]["bad"]:
            lines.append(f"- {r['p']['id']}: thẻ sai/thừa {c['type']} '{c['group']}' ({c['stats']})")
        for g, d, q in r["quote_bad"]:
            lines.append(f"- {r['p']['id']}: câu trích không nguyên văn ({g}, {d}): {q}")
        for x in r["text_problems"]:
            lines.append(f"- {r['p']['id']}: câu chữ: {x}")
    lines += ["", f"Gọi model: đọc bài {read.USAGE}; gom nhóm {topics.USAGE}; thói quen/sự kiện {cards.USAGE}"]
    (out_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
    for r in results:
        (out_dir / f"{r['p']['id']}.md").write_text("\n".join(
            [f"# {r['p']['id']}", ""] + [f"- **{e['date']}** [{e['style'][:12]}; {e['generator'].split('/')[-1]}] "
                                         f"v={r['reads'].get(e['id'], {}).get('valence')} "
                                         f"chủ đề={[t['subject'] for t in r['reads'].get(e['id'], {}).get('topic_items', [])]} "
                                         f"suy nghĩ={[s['code'] for s in r['reads'].get(e['id'], {}).get('thoughts', [])]}  \n"
                                         f"  ý: {'; '.join(e['ideas'])}  \n  _{e['text'][:260]}_" for e in r["entries"]]),
            encoding="utf-8")
    print("\n".join(lines[-(len(gate) + 8):]))
    print(f"\n→ {out_dir / 'report.md'}")


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ("gen", "eval") or sys.argv[2] not in ("dev", "holdout", "holdout2"):
        sys.exit(__doc__)
    if sys.argv[1] == "gen":
        for p in PERSONAS:
            if p["set"] == sys.argv[2]:
                generate(p)
        return
    salt = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--salt=")), "")
    evaluate(sys.argv[2], salt)


if __name__ == "__main__":
    main()
