package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.TopicGroupingAi;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic grouping answers for local development and tests: each new topic takes its first candidate or
 * starts a group named after itself; no merges. Reads only the prompt lines it needs. No network.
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
}
