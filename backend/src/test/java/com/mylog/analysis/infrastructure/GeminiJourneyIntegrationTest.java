package com.mylog.analysis.infrastructure;

import com.mylog.TestcontainersConfiguration;
import com.mylog.analysis.application.*;
import com.mylog.identity.application.VerificationDelivery;
import com.mylog.insight.application.JourneyCardService;
import com.mylog.journal.application.JournalService;
import com.mylog.journal.application.command.CreateJournalEntryCommand;
import com.mylog.platform.crypto.SensitiveDataCipher;
import com.mylog.user.application.UserProfileUseCase;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.math.BigDecimal;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Real adapter HTTP + services + isolated PostgreSQL; providers are local HTTP fixtures, never cloud calls. */
@SpringBootTest(properties={"mylog.identity.enabled=true", "mylog.patterns.extractor=none",
        "mylog.patterns.reader.provider=none", "mylog.patterns.grouping.provider=none",
        "mylog.journey.embedding.provider=${MYLOG_JOURNEY_LIVE_EMBEDDING:fake}", "spring.mail.host=localhost",
        "MYLOG_MAIL_FROM=noreply@mylog.local", "logging.level.root=WARN"})
@Import({TestcontainersConfiguration.class, GeminiJourneyIntegrationTest.Providers.class})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker=true)
class GeminiJourneyIntegrationTest {
    static final ObjectMapper JSON=new ObjectMapper();
    static final AtomicInteger reads=new AtomicInteger(), groups=new AtomicInteger();
    static final String MEETING="Họp với sếp khiến tôi lo lắng.";
    static final String RUN="Chiều chạy bộ tôi thấy vui và thoải mái.";
    static final HttpServer SERVER=startServer();
    static final boolean LIVE="true".equals(System.getenv("MYLOG_JOURNEY_LIVE_VERIFY"));
    static long lastLiveRead;
    @Autowired JourneyReadService reader;
    @Autowired TopicGroupingService grouping;
    @Autowired JourneyCardService cards;
    @Autowired JournalService journal;
    @Autowired UserProfileUseCase users;
    @Autowired SensitiveDataCipher cipher;
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @MockitoBean VerificationDelivery delivery;

    @AfterEach void reportLiveUsageEvenWhenSmokeFails() {
        if(LIVE)System.out.println("LIVE_JOURNEY_CHECKPOINT "+JSON.writeValueAsString(Map.of(
                "readerRequests",reads.get(),"groupingRequests",groups.get(),
                "persistedEntries",jdbc.queryForObject("select count(*) from entry_pattern_extractions where extractor_provider='gemini'",Integer.class),
                "usage",jdbc.queryForList("select provider,operation,sum(input_tokens) as input_tokens,sum(output_tokens) as output_tokens,sum(estimated_cost_usd) as estimated_usd from ai_usage_records group by provider,operation"))));
    }

    @TestConfiguration(proxyBeanMethods=false)
    static class Providers {
        @Bean PatternExtractor fixtureGemini() {
            if (LIVE) {
                var transport=GeminiPatternExtractor.defaultTransport(HttpClient.newHttpClient());
                return new GeminiPatternExtractor("https://generativelanguage.googleapis.com/v1beta",
                        System.getenv().getOrDefault("MYLOG_PATTERNS_READER_MODEL","gemini-3.5-flash-lite"),
                        System.getenv("MYLOG_PATTERNS_READER_API_KEY"),30000,JSON,BigDecimal.ZERO,BigDecimal.ZERO,
                        (u,k,t,b)->{
                            long wait=6200-(System.currentTimeMillis()-lastLiveRead);if(wait>0)Thread.sleep(wait);
                            lastLiveRead=System.currentTimeMillis();reads.incrementAndGet();
                            var reply=transport.post(u,k,t,b);System.out.println("LIVE_JOURNEY reader_http="+reply.status());return reply;
                        });
            }
            return new GeminiPatternExtractor(base()+"/gemini", "gemini-test", "gemini-key", 5000, JSON,
                    BigDecimal.ZERO, BigDecimal.ZERO, GeminiPatternExtractor.defaultTransport(HttpClient.newHttpClient()));
        }
        @Bean TopicGroupingAi fixtureGpt() {
            if(LIVE) {
                var transport=OpenAiPatternExtractor.defaultTransport(HttpClient.newHttpClient());
                return new OpenAiTopicGroupingAi(System.getenv("MYLOG_PATTERNS_GROUPING_ENDPOINT"),
                        System.getenv("MYLOG_PATTERNS_GROUPING_MODEL"),System.getenv("MYLOG_PATTERNS_GROUPING_API_KEY"),120000,JSON,
                        new BigDecimal("2.04"),new BigDecimal("8.16"),(u,k,t,b)->{
                            groups.incrementAndGet();var reply=transport.postJson(u,k,t,b);
                            System.out.println("LIVE_JOURNEY grouping_http="+reply.statusCode());return reply;
                        });
            }
            return new OpenAiTopicGroupingAi(base()+"/gpt", "gpt-test", "gpt-key", 5000, JSON,
                    BigDecimal.ONE, BigDecimal.ONE, OpenAiPatternExtractor.defaultTransport(HttpClient.newHttpClient()));
        }
    }

    @Test void nativeGeminiReadingAndGptGroupingProducePersistedJourneyCardsWithoutDuplicateCalls() throws Exception {
        UUID user=user(); LocalDate today=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        for (int days : new int[]{27,19,10,1}) entry(user, MEETING, days, "NORMAL");
        // Four negative mentions need a positive baseline to pass the unchanged statistical threshold.
        for (int days : new int[]{29,28,26,25,24,23,22,21,20,18,17,16,15,14,9,0}) entry(user, RUN, days, "LOW");
        UUID blockedUser=user();
        entry(blockedUser, MEETING, 2, "HIGH");
        int before=reads.get();
        assertEquals("CONSENT_REQUIRED", reader.readRecent(user,today,40).status());
        assertEquals(before,reads.get());
        users.decideConsent(user,"AI_PROCESSING","v1",true);
        users.decideConsent(user,"THINKING_PATTERNS","jr-v1",true);
        users.decideConsent(blockedUser,"AI_PROCESSING","v1",true);
        users.decideConsent(blockedUser,"THINKING_PATTERNS","jr-v1",true);
        assertEquals(0,reader.readRecent(blockedUser,today,40).read());
        assertEquals(before,reads.get(),"HIGH risk must not reach Gemini");
        var read=reader.readRecent(user,today,40);
        if(LIVE) for(int retry=0;"READER_FAILED".equals(read.status()) && retry<2;retry++) {
            System.out.println("LIVE_JOURNEY reader deferred; continuing pending entries after cooldown");
            Thread.sleep(65000);read=reader.readRecent(user,today,40);
        }
        assertEquals("OK",read.status());
        if(!LIVE){assertEquals(20,read.read());assertEquals(20,read.topics());assertEquals(before+20,reads.get());}
        assertEquals(20,jdbc.queryForObject("select count(*) from entry_pattern_extractions where user_id=? and extractor_provider='gemini'",Integer.class,user));
        assertEquals(4,jdbc.queryForObject("select count(*) from entry_topic_signals where user_id=? and valence=-1",Integer.class,user));
        assertEquals(16,jdbc.queryForObject("select count(*) from entry_topic_signals where user_id=? and valence=1",Integer.class,user));
        assertEquals("OK",grouping.run(user,today).status());
        assertTrue(groups.get()>0);
        assertEquals(0,jdbc.queryForObject("select count(*) from entry_topic_signals where user_id=? and group_id is null",Integer.class,user));
        var result=cards.refresh(user,today);
        assertTrue(result.created()>0,"negative meeting pattern should have enough evidence and contrast with running");
        assertTrue(jdbc.queryForObject("select count(*) from pattern_recognitions where user_id=? and card_type='EMOTION_LINK'",Integer.class,user)>0);
        mvc.perform(get("/api/v1/patterns").param("scope","journey").with(jwt().jwt(j->j.subject(user.toString()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.consentScope").value("JOURNEY"))
                .andExpect(jsonPath("$.items[0].type").value("EMOTION_LINK"))
                .andExpect(jsonPath("$.items[0].direction").value("NEG"));
        int after=reads.get(), afterGroups=groups.get();
        assertEquals(0,reader.readRecent(user,today,40).read());
        assertEquals("NOTHING_TO_DO",grouping.run(user,today).status());
        assertEquals(after,reads.get()); assertEquals(afterGroups,groups.get());
        if(LIVE)System.out.println("LIVE_JOURNEY_RESULT "+JSON.writeValueAsString(Map.of("entries",20,"readerRequests",reads.get()-before,
                "groupingRequests",groups.get(),"usage",jdbc.queryForList("select provider,operation,sum(input_tokens) as input_tokens,sum(output_tokens) as output_tokens,sum(estimated_cost_usd) as estimated_usd from ai_usage_records group by provider,operation"))));
    }

    private UUID user() {
        UUID id=UUID.randomUUID();String email="gemini-journey-"+id+"@example.test";
        var e=cipher.encrypt("users.email",id,id,email);
        jdbc.update("insert into users(id,email_lookup_hash,encrypted_email,email_iv,email_wrapped_key,email_key_version,password_hash,auth_provider,status,created_at,updated_at) values (?,?,?,?,?,?,'test','LOCAL','ACTIVE',now(),now())",
                id,cipher.lookupHash(email),e.ciphertext(),e.iv(),e.wrappedKey(),e.keyVersion());
        users.createDefault(id,"Asia/Ho_Chi_Minh","vi","v1","v1",Instant.now().minusSeconds(60));return id;
    }
    private void entry(UUID user,String text,int days,String risk) {
        var content=JSON.readTree(JSON.writeValueAsString(Map.of("type","doc","content",List.of(Map.of("type","paragraph","content",List.of(Map.of("type","text","text",text)))))));
        UUID id=journal.create(user,new CreateJournalEntryCommand("Nhật ký synthetic",content,null,
                Instant.now().minus(days,ChronoUnit.DAYS),"Asia/Ho_Chi_Minh",null,null,null,null,null),"gemini-it-"+UUID.randomUUID()).id();
        jdbc.update("update journal_entries set risk_level=? where id=?",risk,id);
    }
    static String base() {return "http://127.0.0.1:"+SERVER.getAddress().getPort();}
    @AfterAll static void stop(){SERVER.stop(0);}
    static HttpServer startServer() {
        try {
            var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
            server.createContext("/",exchange->{
                try {
                    var request=JSON.readTree(new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
                    Object response;
                    if(exchange.getRequestURI().getPath().startsWith("/gemini/")) {
                        assertEquals("gemini-key",exchange.getRequestHeaders().getFirst("x-goog-api-key"));
                        assertNull(exchange.getRequestURI().getQuery());reads.incrementAndGet();
                        var input=JSON.readTree(request.path("contents").path(0).path("parts").path(0).path("text").asText());
                        assertEquals(2,input.size());String text=input.path("journalText").asText();boolean meeting=text.equals(MEETING);
                        var content=Map.of("signals",List.of(),"valence",meeting?-1:1,"topics",List.of(Map.of(
                                "subject",meeting?"họp với sếp":"chạy bộ","valence",meeting?-1:1,"quote",text)));
                        response=Map.of("candidates",List.of(Map.of("finishReason","STOP","content",Map.of("parts",List.of(Map.of("text",JSON.writeValueAsString(content)))))),
                                "usageMetadata",Map.of("promptTokenCount",100,"candidatesTokenCount",40));
                    } else {
                        assertEquals("Bearer gpt-key",exchange.getRequestHeaders().getFirst("Authorization"));groups.incrementAndGet();
                        String prompt=request.path("messages").path(1).path("content").asText();
                        String system=request.path("messages").path(0).path("content").asText();
                        Object content;
                        if(system.equals(TopicGroupingService.GROUP_INSTRUCTIONS)) {
                            var assignments=new ArrayList<Map<String,Object>>();var matcher=Pattern.compile("(?m)^(\\d+)\\. (.*?) — ngày").matcher(prompt);
                            while(matcher.find()) assignments.add(Map.of("index",Integer.parseInt(matcher.group(1)),"group","new:"+matcher.group(2)));
                            content=Map.of("assign",assignments);
                        } else content=Map.of("merge",List.of());
                        response=Map.of("choices",List.of(Map.of("finish_reason","stop","message",Map.of("content",JSON.writeValueAsString(content)))),
                                "usage",Map.of("prompt_tokens",100,"completion_tokens",40));
                    }
                    byte[] bytes=JSON.writeValueAsBytes(response);exchange.getResponseHeaders().set("Content-Type","application/json");
                    exchange.sendResponseHeaders(200,bytes.length);exchange.getResponseBody().write(bytes);
                } finally {exchange.close();}
            });server.start();return server;
        } catch(java.io.IOException error){throw new IllegalStateException("Cannot start test HTTP fixture",error);}
    }
}
