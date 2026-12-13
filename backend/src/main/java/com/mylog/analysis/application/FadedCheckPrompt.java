package com.mylog.analysis.application;

import java.util.List;

/**
 * Provider question for a FADED candidate (spec/15 §4, {@code jr-faded-v2} of {@code pattern-lab/lab/cards.py}):
 * one call answering "routine or event" and "still mentioned in the later entries". The user message carries the
 * group name, its mentions (topic and quote) and up to 20 later entries cut to 600 characters; never IDs, email
 * or dates (spec/15 §6; the lab sent dates, the backend drops them like the grouping prompt).
 */
public final class FadedCheckPrompt {
    public static final String VERSION = "jr-faded-v2";
    public static final int MAX_MENTIONS = 12;
    public static final int MAX_LATER = 20;
    public static final int TEXT_CHARS = 600;

    public static final String INSTRUCTIONS = """
            Bạn nhận tên một nhóm chuyện trong nhật ký của một người, các lần người đó từng nhắc tới (chủ đề và câu
            trong bài, theo thứ tự thời gian), và nội dung các bài người đó viết SAU lần nhắc cuối. Trả lời hai câu:
            1. kind: đây là VIỆC LẶP LẠI (thói quen, sở thích, hoạt động đều đặn có thể tiếp tục mãi) hay SỰ KIỆN (một dịp, một kế
               hoạch hay một giai đoạn có ngày kết thúc tự nhiên, xong là hết: chuẩn bị cưới, ôn thi, chuyến đi, dự án).
            2. still_mentioned: trong các bài viết sau, người đó CÓ còn nhắc tới việc này như việc vẫn đang làm không, kể cả chỉ một
               câu thoáng qua (vd "pha ấm trà ngồi nghỉ")? Nhắc rằng đã thôi, lâu rồi không làm, hay nhớ việc đó thì trả false.
            Trả JSON {"kind":"ROUTINE"|"EVENT","still_mentioned":true|false}.""";

    /** A past mention: topic and its verbatim quote (may be null). */
    public record Mention(String subject, String quote) {}

    private FadedCheckPrompt() {}

    /** {@code mentions} oldest first; {@code laterTexts} oldest first (only the last 20 are sent). */
    public static String build(String groupName, List<Mention> mentions, List<String> laterTexts) {
        StringBuilder out = new StringBuilder("Nhóm: ").append(groupName).append("\nCác lần nhắc (kèm câu trong bài):\n");
        for (Mention m : mentions.subList(0, Math.min(MAX_MENTIONS, mentions.size()))) {
            out.append("- ").append(m.subject());
            if (m.quote() != null && !m.quote().isBlank()) out.append(": \"").append(m.quote()).append('"');
            out.append('\n');
        }
        out.append("\nCác bài viết sau lần nhắc cuối:\n");
        List<String> later = laterTexts.subList(Math.max(0, laterTexts.size() - MAX_LATER), laterTexts.size());
        if (later.isEmpty()) out.append("(không có)");
        for (int i = 0; i < later.size(); i++) {
            String text = later.get(i) == null ? "" : later.get(i);
            if (i > 0) out.append('\n');
            out.append("[bài ").append(i + 1).append("] ").append(text, 0, Math.min(TEXT_CHARS, text.length()));
        }
        return out.toString();
    }
}
