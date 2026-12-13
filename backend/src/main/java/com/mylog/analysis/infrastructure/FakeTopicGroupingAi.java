package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicGroupingAi;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic grouping answers for local development and tests: each new topic takes its first candidate or
 * starts a group named after itself; no merges; FADED answers by keyword. Reads only the prompt lines it needs. No network.
 */
final class FakeTopicGroupingAi implements TopicGroupingAi {
    static final String PROVIDER = "fake";
    static final String MODEL = "first-candidate";
    private static final Pattern LINE = Pattern.compile("^(\\d+)\\. (.+?) — ngày \\d+ — ứng viên: (.+)$", Pattern.MULTILINE);

    @Override
    public Result<Assignment> assign(String prompt) {
        List<Assignment> out = new ArrayList<>();
        Matcher m = LINE.matcher(prompt);
        while (m.find()) {
            String first = m.group(3).split(",")[0].strip();
            out.add(new Assignment(Integer.parseInt(m.group(1)), first.matches("G\\d+") ? first : "new:" + m.group(2)));
        }
        return new Result<>(true, out, PROVIDER, MODEL, "fake-jr-group-v2", 0, 0, BigDecimal.ZERO);
    }

    @Override
    public Result<Merge> merge(String prompt) {
        return new Result<>(true, List.of(), PROVIDER, MODEL, "fake-jr-merge-v3", 0, 0, BigDecimal.ZERO);
    }

    /**
     * EVENT when the group name sounds like a one-off ("chuẩn bị", "chuyến", "ôn thi", "cưới"); still mentioned when
     * a later entry contains the group name.
     */
    @Override
    public Result<Faded> faded(String prompt) {
        Matcher name = Pattern.compile("^Nhóm: (.+)$", Pattern.MULTILINE).matcher(prompt);
        if (!name.find()) return Result.failed(PROVIDER, MODEL, "fake-jr-faded-v2");
        String group = name.group(1).strip().toLowerCase(java.util.Locale.ROOT);
        int later = prompt.indexOf("\nCác bài viết sau lần nhắc cuối:\n");
        String laterText = later < 0 ? "" : prompt.substring(later).toLowerCase(java.util.Locale.ROOT);
        boolean event = group.matches(".*(chuẩn bị|chuyến|ôn thi|cưới).*");
        return new Result<>(true, List.of(new Faded(event ? "EVENT" : "ROUTINE", laterText.contains(group))),
                PROVIDER, MODEL, "fake-jr-faded-v2", 0, 0, BigDecimal.ZERO);
    }
}
