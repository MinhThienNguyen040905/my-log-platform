package com.mylog.analysis;

import com.mylog.analysis.application.PatternExtractor.Topic;
import com.mylog.analysis.application.TopicValidator;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Topic rules of spec/15 §3.2, same cases as pattern-lab accept_topics. Synthetic text only. */
class TopicValidatorTest {
    static final String TEXT = "Sáng nay họp với sếp lại bị hỏi dồn. Chiều đi chạy bộ ở công viên, thấy nhẹ cả người.";

    @Test void keepsConcreteTopicsNormalizedWithVerbatimQuotes() {
        var accepted = TopicValidator.accept(List.of(
                new Topic("  Họp với Sếp. ", -1, "“Sáng nay họp với sếp lại bị hỏi dồn.”"),
                new Topic("chạy bộ", 2, "Chiều đi chạy bộ ở công viên, thấy nhẹ cả người.")), "Thứ hai", TEXT);
        assertEquals(List.of("họp với sếp", "chạy bộ"), accepted.stream().map(Topic::subject).toList());
        assertEquals("Sáng nay họp với sếp lại bị hỏi dồn.", accepted.getFirst().quote());
        assertEquals(2, accepted.get(1).valence());
    }

    @Test void dropsFeelingsPrivateSubjectsBadShapesAndDuplicates() {
        var accepted = TopicValidator.accept(List.of(
                new Topic("tâm trạng chán", -1, "x"),
                new Topic("lo", -1, "x"),
                new Topic("người yêu cũ", -1, "x"),
                new Topic("tiền lương tháng này", 0, "x"),
                new Topic("một hai ba bốn năm sáu bảy", 0, "x"),
                new Topic("", 0, "x"),
                new Topic("lo âu", -1, "x"),
                new Topic("công viên", 1, "x"),
                new Topic("Công viên", 1, "x"),
                new Topic("lớp học", 0, "x")), "", TEXT);
        // "lo âu" starts with the feeling "lo"; "lớp học" does not ("lo" must be a whole first word).
        assertEquals(List.of("công viên", "lớp học"), accepted.stream().map(Topic::subject).toList());
    }

    @Test void aQuoteNotInTheEntryIsDroppedButTheTopicCountsAndBadValenceIsNeutral() {
        var accepted = TopicValidator.accept(List.of(new Topic("họp với sếp", 7, "Sếp nói mình làm sai hết.")), "", TEXT);
        assertEquals(1, accepted.size());
        assertNull(accepted.getFirst().quote());
        assertEquals(0, accepted.getFirst().valence());
    }

    @Test void atMostFourTopicsAndEntryValenceRange() {
        var many = List.of(new Topic("một", 0, ""), new Topic("hai", 0, ""), new Topic("ba", 0, ""),
                new Topic("bốn", 0, ""), new Topic("năm", 0, ""));
        assertEquals(TopicValidator.MAX_TOPICS, TopicValidator.accept(many, "", TEXT).size());
        assertEquals(-2, TopicValidator.entryValence(-2));
        assertNull(TopicValidator.entryValence(3));
        assertNull(TopicValidator.entryValence(null));
        assertTrue(TopicValidator.accept(null, "", TEXT).isEmpty());
    }
}
