package com.mylog.insight;

import com.mylog.analysis.application.FadedCheckPrompt;
import com.mylog.insight.application.JourneyCardTexts;
import com.mylog.insight.domain.JourneyCardRules.Type;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Journey card wording (spec/15 §5) and the FADED prompt (§4, §6). Synthetic text only. */
class JourneyCardTextsTest {
    static final List<String> CODES = List.of("CATASTROPHIZING", "ALL_OR_NOTHING", "OVERGENERALIZATION", "MIND_READING",
            "SHOULD_STATEMENTS", "SELF_LABELING", "PERSONALIZATION", "DISCOUNTING_POSITIVE", "EMOTIONAL_REASONING",
            "RUMINATION", "WORRY_LOOP", "AVOIDANCE", "PROCRASTINATION_GUILT", "PERFECTIONISM", "PEOPLE_PLEASING",
            "HARSH_SELF_CRITICISM", "SOCIAL_WITHDRAWAL");

    @Test void everyTemplatePassesTheWordingCheck() {
        List<String> problems = new ArrayList<>();
        for (String code : CODES) {
            problems.addAll(check(Type.TP, code));
            problems.addAll(check(Type.EL_NEG_THOUGHT, code));
            assertEquals("TP_" + code, JourneyCardTexts.knowledgeTopic(Type.EL_NEG_THOUGHT, code));
        }
        for (Type type : List.of(Type.EL_NEG, Type.EL_POS, Type.FADED)) problems.addAll(check(type, null));
        assertEquals(List.of(), problems);
        assertEquals("JR_NEG_TOPIC", JourneyCardTexts.knowledgeTopic(Type.EL_NEG, null));
        assertEquals("JR_POS_KEEP", JourneyCardTexts.knowledgeTopic(Type.EL_POS, null));
        assertEquals("JR_FADED_POSITIVE", JourneyCardTexts.knowledgeTopic(Type.FADED, null));
    }

    @Test void cardSentencesFollowTheSpecTemplates() {
        assertEquals("Trong 30 ngày qua, bạn nhắc tới \"họp với sếp\" 6 lần, và 5 lần trong đó bài viết khá nặng lòng. "
                        + "Có thể chuyện này đang lấy đi nhiều sức của bạn. Điều này có đúng với bạn không?",
                JourneyCardTexts.narrative(Type.EL_NEG, "họp với sếp", null, 6, 5, 3, null));
        assertEquals("Trước đây bạn hay nhắc tới \"bơi\", thường vào những lúc vui, nhưng đã 50 ngày nay không thấy nhắc "
                + "nữa. Dạo này mọi thứ với bạn thế nào?", JourneyCardTexts.narrative(Type.FADED, "bơi", null, 4, 4, 2, 50));
        assertEquals("Một chuyện hay làm bạn nặng lòng", JourneyCardTexts.title(Type.EL_NEG_THOUGHT, "RUMINATION"));
        assertEquals("Thử từng bước với \"bơi\"", JourneyCardTexts.planGoal(Type.FADED, "bơi", null));
        assertEquals("Mỗi ngày ghi một dòng về bước đang thử", JourneyCardTexts.planHabit(null));
        assertTrue(JourneyCardTexts.planHabit("RUMINATION").startsWith("Ghi lại khi nhận ra mình đang "));
    }

    @Test void followUpSentencesNeverBlameOrClaimCause() {
        for (Type type : List.of(Type.EL_NEG, Type.TP))
            for (String verdict : List.of("TOT_LEN", "CHUA_DOI", "CHUA_DU"))
                for (boolean done : List.of(true, false)) {
                    String text = JourneyCardTexts.progress(type, "họp với sếp", "RUMINATION", verdict, 7, 7, 1, 7, done);
                    assertEquals(List.of(), JourneyCardTexts.textProblems(text, verdict));
                    assertFalse(text.contains("nhờ kế hoạch"));
                }
        assertTrue(JourneyCardTexts.progress(Type.EL_NEG, "họp với sếp", null, "TOT_LEN", 7, 7, 1, 7, false)
                .contains("7/7 lần nhắc về \"họp với sếp\" bạn thấy nặng lòng; từ khi bắt đầu là 1/7"));
    }

    @Test void theCheckerCatchesForbiddenWordsLinksAndMissingQuestions() {
        assertFalse(JourneyCardTexts.problems("Bạn bị trầm cảm.", List.of("a", "b", "c")).isEmpty());
        assertFalse(JourneyCardTexts.problems("Gọi 19001234 nhé?", List.of("a", "b", "c")).isEmpty());
        assertFalse(JourneyCardTexts.problems("Xem https://x.test?", List.of("a", "b", "c")).isEmpty());
        assertFalse(JourneyCardTexts.problems("Ổn không?", List.of("a", "b")).isEmpty());
        assertTrue(JourneyCardTexts.problems("Ổn không?", List.of("a", "b", "c")).isEmpty());
    }

    @Test void fadedPromptCarriesNoDatesAndCutsLongEntries() {
        List<FadedCheckPrompt.Mention> mentions = new ArrayList<>();
        for (int i = 0; i < 15; i++) mentions.add(new FadedCheckPrompt.Mention("bơi " + i, i == 0 ? null : "Sáng nay đi bơi."));
        List<String> later = new ArrayList<>();
        for (int i = 0; i < 25; i++) later.add("Bài " + i + " " + "x".repeat(700));
        String prompt = FadedCheckPrompt.build("bơi buổi sáng", mentions, later);
        assertTrue(prompt.startsWith("Nhóm: bơi buổi sáng\n"));
        assertTrue(prompt.contains("- bơi 0\n"), "a mention without quote has no quote part");
        assertTrue(prompt.contains("- bơi 11: \"Sáng nay đi bơi.\""));
        assertFalse(prompt.contains("bơi 12"), "at most 12 mentions");
        assertTrue(prompt.contains("[bài 1] Bài 5 "), "only the last 20 later entries");
        assertFalse(prompt.contains("[bài 21]"));
        assertFalse(prompt.contains("x".repeat(601)), "each entry cut to 600 characters");
        assertFalse(prompt.matches("(?s).*\\d{4}-\\d{2}-\\d{2}.*"), "no dates");
        assertTrue(FadedCheckPrompt.build("bơi", List.of(), List.of()).endsWith("(không có)"));
    }

    private static List<String> check(Type type, String code) {
        String narrative = JourneyCardTexts.narrative(type, "chủ đề", code, 30, 30, 5, 89);
        return JourneyCardTexts.problems(narrative, JourneyCardTexts.steps(type, code)).stream()
                .map(p -> type + "/" + code + ": " + p).toList();
    }
}
