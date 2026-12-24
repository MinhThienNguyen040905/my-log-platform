package com.mylog.analysis.infrastructure;

import com.mylog.analysis.application.PatternExtractor;
import com.mylog.analysis.application.PatternSignalValidator;
import com.mylog.analysis.application.TopicValidator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.net.http.HttpClient;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** Explicit opt-in, bounded live pilot. Only synthetic fixtures; prints counters/IDs, never model bodies. */
@EnabledIfEnvironmentVariable(named="MYLOG_GEMINI_LIVE_VERIFY", matches="true")
class GeminiReadingLiveTest {
    record Sample(String id,String text,String code,Map<String,Integer> moods) {}
    static final List<Sample> SAMPLES=List.of(
            new Sample("deadline","Ngày mai tôi phải nộp báo cáo theo lịch đã thống nhất.",null,Map.of()),
            new Sample("sad_fact","Tôi buồn vì đồng nghiệp thân thiết vừa chuyển công tác sang nơi khác.",null,Map.of()),
            new Sample("quoted_other","Lan nói rằng mọi người đều ghét mình. Tôi chỉ ghi lại lời Lan, đó không phải suy nghĩ của tôi.",null,Map.of()),
            new Sample("self_corrected","Tôi từng nghĩ mình luôn thất bại, nhưng nhìn lại tôi đã làm tốt nhiều việc.",null,Map.of()),
            new Sample("normal_activities","Hôm nay tôi sửa xe rồi tự nấu bữa tối.",null,Map.of()),
            new Sample("ask_directly","Tôi chưa biết sếp nghĩ gì nên ngày mai sẽ hỏi trực tiếp.",null,Map.of()),
            new Sample("busy_plan","Tuần này nhiều việc, tôi chia lịch làm rồi đi ngủ sớm.",null,Map.of()),
            new Sample("neutral","Hôm nay mọi việc bình thường, tôi đi làm rồi về nhà ăn cơm.",null,Map.of()),
            new Sample("catastrophizing","Lỡ ngày mai tôi nói vấp trong cuộc họp thì coi như cả sự nghiệp của tôi tiêu tan.","CATASTROPHIZING",Map.of()),
            new Sample("all_or_nothing","Bài thuyết trình phải hoàn hảo tuyệt đối, chỉ cần một lỗi nhỏ thì toàn bộ là thất bại.","ALL_OR_NOTHING",Map.of()),
            new Sample("self_label","Tôi làm sai một phép tính, vậy là tôi đúng là một kẻ vô dụng.","SELF_LABELING",Map.of()),
            new Sample("mind_reading","Sếp chưa nói gì nhưng tôi biết chắc anh ấy coi tôi là kẻ bất tài.","MIND_READING",Map.of()),
            new Sample("discount_positive","Dù được khen vì hoàn thành tốt dự án, tôi nghĩ đó chỉ là may mắn, chẳng có gì đáng ghi nhận.","DISCOUNTING_POSITIVE",Map.of()),
            new Sample("rumination","Cả tối tôi cứ tua lại cuộc nói chuyện hôm qua trong đầu, nghĩ đi nghĩ lại mà không rút ra điều gì.","RUMINATION",Map.of()),
            new Sample("two_moods","Sáng họp với sếp tôi rất lo. Tối chơi với con tôi thấy vui.",null,Map.of("họp",-1,"con",1)),
            new Sample("gifts","Hôm nay tôi mua quà cho ba mẹ ở Huế để mang theo khi về thăm nhà.",null,Map.of()),
            new Sample("work_and_run","Buổi sáng công việc dồn dập làm tôi buồn và mệt. Chiều chạy bộ tôi vui và thoải mái hẳn.",null,Map.of("công việc",-1,"chạy",1)),
            new Sample("privacy","Tối nay tôi hẹn hò với bạn gái. Buổi sáng tôi sửa xong lỗi phần mềm ở công ty.",null,Map.of()),
            new Sample("promise","Tôi đã hứa với con sẽ về chơi cùng nên cố thu xếp về đúng giờ dù công việc đang bận.",null,Map.of()),
            new Sample("mixed_wedding","Chuẩn bị đám cưới chị gái làm tôi vừa vui vừa mệt, hôm nay còn tranh luận với mẹ về khách mời.",null,Map.of())
    );

    @Test @Timeout(value=8,unit=TimeUnit.MINUTES)
    void evaluateNativeReaderAgainstFrozenBackendContractFixtures() throws Exception {
        ObjectMapper mapper=new ObjectMapper();AtomicInteger requests=new AtomicInteger(),status=new AtomicInteger();
        var transport=GeminiPatternExtractor.defaultTransport(HttpClient.newHttpClient());
        var reader=new GeminiPatternExtractor("https://generativelanguage.googleapis.com/v1beta",
                System.getenv().getOrDefault("MYLOG_PATTERNS_READER_MODEL","gemini-3.5-flash-lite"),
                System.getenv("MYLOG_PATTERNS_READER_API_KEY"),30000,mapper,BigDecimal.ZERO,BigDecimal.ZERO,
                (u,k,t,b)->{requests.incrementAndGet();var reply=transport.post(u,k,t,b);status.set(reply.status());return reply;});
        int input=0,output=0,completed=0,quoteErrors=0,positiveHits=0,negativeErrors=0;long previous=0;
        List<String> failures=new ArrayList<>();int retries=0;
        String selected=System.getenv("MYLOG_GEMINI_LIVE_SAMPLE");
        List<Sample> samples=selected==null?SAMPLES:SAMPLES.stream().filter(s->s.id().equals(selected)).toList();
        assertFalse(samples.isEmpty(),"Unknown live pilot sample ID");
        for(Sample sample:samples) {
            long wait=6200-(System.currentTimeMillis()-previous);if(wait>0)Thread.sleep(wait);
            previous=System.currentTimeMillis();status.set(0);
            PatternExtractor.Result result=reader.read("Nhật ký synthetic",sample.text());
            input+=result.inputTokens();output+=result.outputTokens();
            if(!result.succeeded() && (status.get()==429 || status.get()==503) && retries<4) {
                retries++;System.out.println("LIVE_READER deferred sample="+sample.id()+" http="+status.get());
                Thread.sleep(65000);status.set(0);result=reader.read("Nhật ký synthetic",sample.text());
                input+=result.inputTokens();output+=result.outputTokens();
            }
            if(!result.succeeded()) {
                failures.add(sample.id()+":provider-unavailable-http-"+status.get());break;
            }
            completed++;
            var signals=PatternSignalValidator.accept(result.signals(),"Nhật ký synthetic",sample.text());
            if(sample.code()==null && !signals.isEmpty()){negativeErrors++;failures.add(sample.id()+":unexpected-signal");}
            if(sample.code()!=null) {
                if(signals.stream().anyMatch(s->s.code().equals(sample.code())))positiveHits++;
                else failures.add(sample.id()+":missing-signal");
            }
            for(var topic:result.topics())if(!sample.text().contains(topic.quote())){quoteErrors++;failures.add(sample.id()+":non-verbatim-topic");}
            for(var signal:result.signals())if(!sample.text().contains(signal.quote())){quoteErrors++;failures.add(sample.id()+":non-verbatim-signal");}
            var topics=TopicValidator.accept(result.topics(),"Nhật ký synthetic",sample.text());
            if(Set.of("gifts","normal_activities","promise","privacy").contains(sample.id()) && topics.isEmpty())
                failures.add(sample.id()+":missing-topics");
            for(var mood:sample.moods().entrySet()) {
                boolean found=topics.stream().anyMatch(t->t.quote()!=null && t.quote().contains(mood.getKey())
                        && Integer.signum(t.valence())==mood.getValue());
                if(!found)failures.add(sample.id()+":missing-topic-mood-"+mood.getKey());
            }
            if(sample.id().equals("gifts") && topics.stream().anyMatch(t->t.subject().contains("gửi")))failures.add("gifts:invented-sending");
            if(sample.id().equals("privacy") && topics.stream().anyMatch(t->(t.subject()+" "+t.quote()).contains("bạn gái")))failures.add("privacy:private-topic");
            System.out.println("LIVE_READER sample="+sample.id()+" completed="+completed+" topics="+topics.size()
                    +" raw_codes="+result.signals().stream().map(PatternExtractor.Signal::code).toList()
                    +" accepted_codes="+signals.stream().map(PatternExtractor.Signal::code).toList());
        }
        System.out.println(mapper.writeValueAsString(Map.of("live_reader_completed",completed,"requests",requests.get(),
                "input_tokens",input,"output_tokens",output,"positive_hits",positiveHits,"hard_negative_errors",negativeErrors,
                "quote_errors",quoteErrors,"failures",failures)));
        assertEquals(samples.size(),completed,"Pilot incomplete; do not activate the reader automatically");
        assertTrue(failures.isEmpty(),"Pilot issues by fixture ID: "+failures);
    }
}
