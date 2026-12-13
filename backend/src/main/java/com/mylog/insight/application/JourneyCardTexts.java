package com.mylog.insight.application;

import com.mylog.insight.domain.JourneyCardRules.Type;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * DRAFT wording of journey cards (spec/15 §5; Java port of {@code pattern-lab/lab/suggest.py} and the texts of
 * {@code progress.py}). Templates only: no model writes a card sentence or advice. The three fallback steps of
 * the {@code JR_*} topics are copied from the drafts in {@code knowledge-content/extra/} and, like
 * {@link ThinkingPatternTexts}, must be reviewed by a person before any use with real users. Cards say "goes
 * with", never "causes".
 */
public final class JourneyCardTexts {
    public static final int MAX_NARRATIVE = 420;

    private static final Map<String, List<String>> TOPIC_STEPS = Map.of(
            "JR_NEG_TOPIC", List.of(
                    "Mỗi lần chuyện này xảy ra, ghi một dòng: chuyện gì, và lúc đó mình cần gì nhất.",
                    "Chọn một việc nhỏ giúp mình dễ chịu hơn sau những lần như vậy, ví dụ đi bộ mười phút, nghỉ một chút, nhắn cho một người tin cậy, rồi thử làm.",
                    "Nhìn lại các dòng đã ghi: phần nào nằm trong tay mình, phần nào không. Với phần trong tay, chọn một bước nhỏ; với phần không, cho phép mình buồn mà không tự trách."),
            "JR_POS_KEEP", List.of(
                    "Mỗi lần có việc này, ghi lại một điều cụ thể mình thích ở đó.",
                    "Giữ chỗ cho nó trong lịch tuần, kể cả khi bận; một lần ngắn cũng được.",
                    "Thử làm nó theo một cách mới, hoặc rủ thêm một người cùng làm."),
            "JR_FADED_POSITIVE", List.of(
                    "Chưa cần làm gì, chỉ tự hỏi: điều gì đã thay đổi khiến mình ít làm việc này, và mình có nhớ nó không?",
                    "Nếu vẫn muốn, thử một lần thật ngắn và nhẹ hơn trước, ví dụ mười lăm phút thay vì một giờ.",
                    "Nếu không muốn quay lại, nghĩ xem việc nào khác có thể cho mình cảm giác tương tự, và thử một lần."));

    private static final List<String> FORBIDDEN = List.of("trầm cảm", "rối loạn", "bệnh", "chẩn đoán", "điều trị",
            "thuốc", "tâm thần", "hoảng loạn", "tự tử", "tự hại", "bạn bị", "bất thường", "nguy hiểm", "gây ra",
            "vì thế nên", "chắc chắn bạn");
    private static final Pattern LONG_NUMBER = Pattern.compile("\\d{4,}");

    private JourneyCardTexts() {}

    /** Knowledge topic of the card: TP_&lt;CODE&gt; when it carries a thinking pattern, else a JR_* topic. */
    public static String knowledgeTopic(Type type, String code) {
        return switch (type) {
            case TP, EL_NEG_THOUGHT -> "TP_" + code;
            case EL_NEG -> "JR_NEG_TOPIC";
            case EL_POS -> "JR_POS_KEEP";
            case FADED -> "JR_FADED_POSITIVE";
        };
    }

    public static String title(Type type, String code) {
        return switch (type) {
            case TP -> capitalize(ThinkingPatternTexts.of(code).name());
            case EL_NEG, EL_NEG_THOUGHT -> "Một chuyện hay làm bạn nặng lòng";
            case EL_POS -> "Điều giúp bạn thấy tốt hơn";
            case FADED -> "Một điều bạn từng thích";
        };
    }

    /**
     * Card sentence. {@code label}: the topic label stored on the card; {@code total}/{@code hits}: mentions in the
     * window and those with the card's mood; thinking-pattern cards use the 06 sentence.
     */
    public static String narrative(Type type, String label, String code, int total, int hits, int weeks, Integer silence) {
        return switch (type) {
            case TP -> ThinkingPatternTexts.narrative(code, total, weeks);
            case EL_NEG_THOUGHT -> {
                var tp = ThinkingPatternTexts.of(code);
                yield "Trong 30 ngày qua, bạn nhắc tới \"" + label + "\" " + total + " lần, và " + hits
                        + " lần trong đó bài viết khá nặng lòng. Những lúc ấy hay có kiểu \"" + tp.name() + "\": "
                        + tp.explanation() + " Điều này có đúng với bạn không?";
            }
            case EL_NEG -> "Trong 30 ngày qua, bạn nhắc tới \"" + label + "\" " + total + " lần, và " + hits
                    + " lần trong đó bài viết khá nặng lòng. Có thể chuyện này đang lấy đi nhiều sức của bạn. "
                    + "Điều này có đúng với bạn không?";
            case EL_POS -> "Những lần nhắc tới \"" + label + "\", bạn thường viết nhẹ nhàng, vui hơn (" + hits + "/"
                    + total + " lần trong 30 ngày qua). Có vẻ đây là điều giúp bạn thấy tốt hơn. Bạn thấy có đúng không?";
            case FADED -> "Trước đây bạn hay nhắc tới \"" + label + "\", thường vào những lúc vui, nhưng đã " + silence
                    + " ngày nay không thấy nhắc nữa. Dạo này mọi thứ với bạn thế nào?";
        };
    }

    /** Fallback steps while no approved knowledge article exists (contentReviewed = false). */
    public static List<String> steps(Type type, String code) {
        return switch (type) {
            case TP, EL_NEG_THOUGHT -> ThinkingPatternTexts.steps(code);
            default -> TOPIC_STEPS.get(knowledgeTopic(type, code));
        };
    }

    public static String planGoal(Type type, String label, String code) {
        return type == Type.TP ? "Thử từng bước: " + ThinkingPatternTexts.of(code).name()
                : "Thử từng bước với \"" + label + "\"";
    }

    public static String planHabit(String code) {
        return code != null ? "Ghi lại khi nhận ra mình đang " + ThinkingPatternTexts.of(code).name()
                : "Mỗi ngày ghi một dòng về bước đang thử";
    }

    /** Follow-up sentence (spec/15 §4): no blame, no promise, never "thanks to the plan". */
    public static String progress(Type type, String label, String code, String verdict, int beforeHits,
                                  int beforeTotal, int afterHits, int afterTotal, boolean done) {
        boolean topical = type != Type.TP;
        String subject = topical ? "\"" + label + "\"" : ThinkingPatternTexts.of(code).name();
        return switch (verdict) {
            case "TOT_LEN" -> "Bốn tuần trước khi bắt đầu, " + beforeHits + "/" + beforeTotal + " "
                    + (topical ? "lần nhắc" : "bài") + " về " + subject + " bạn "
                    + (topical ? "thấy nặng lòng" : "có kiểu nghĩ này") + "; từ khi bắt đầu là " + afterHits + "/"
                    + afterTotal + ". Có vẻ chuyện này đang nhẹ hơn với bạn. Điều gì đã giúp bạn, theo bạn?";
            case "CHUA_DOI" -> "Những gì bạn viết về " + subject + " chưa cho thấy thay đổi rõ, và điều đó cũng bình "
                    + "thường: có những chuyện cần nhiều thời gian hơn. Bạn muốn tiếp tục, thử một bước khác, hay tạm dừng?";
            case "CHUA_DU" -> done
                    ? "Bốn tuần qua chưa có nhiều bài nhắc tới " + subject + " nên mình chưa thể so sánh. "
                            + "Không sao cả, bạn có thể tiếp tục kế hoạch nếu thấy hợp."
                    : "Mình sẽ so sánh khi bạn viết thêm vài bài nhắc tới " + subject + ". Bạn cứ viết như bình thường.";
            default -> throw new IllegalArgumentException("Unknown verdict");
        };
    }

    /** Automatic wording check (spec/15 §5); an empty list means the card may be stored. */
    public static List<String> problems(String narrative, List<String> steps) {
        List<String> out = new ArrayList<>(textProblems(narrative, "narrative"));
        for (String step : steps) out.addAll(textProblems(step, "step"));
        if (!narrative.strip().endsWith("?")) out.add("narrative: not a question");
        if (steps.size() != 3) out.add("steps: " + steps.size() + " instead of 3");
        if (narrative.length() > MAX_NARRATIVE) out.add("narrative: longer than " + MAX_NARRATIVE);
        return out;
    }

    public static List<String> textProblems(String text, String where) {
        List<String> out = new ArrayList<>();
        String low = text.toLowerCase(Locale.ROOT);
        for (String word : FORBIDDEN) if (low.contains(word)) out.add(where + ": forbidden word");
        if (LONG_NUMBER.matcher(text).find()) out.add(where + ": long number");
        if (low.contains("http") || low.contains("www.")) out.add(where + ": link");
        return out;
    }

    private static String capitalize(String s) {
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(Locale.ROOT) + s.substring(1);
    }
}
