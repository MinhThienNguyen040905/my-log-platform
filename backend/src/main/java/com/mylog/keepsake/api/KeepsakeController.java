package com.mylog.keepsake.api;

import com.mylog.keepsake.api.request.CreateLetterRequest;
import com.mylog.keepsake.api.request.CreateWinRequest;
import com.mylog.keepsake.api.request.OpenLetterRequest;
import com.mylog.keepsake.api.request.SaveMotivationRequest;
import com.mylog.keepsake.api.request.UpdateKeepsakePreferencesRequest;
import com.mylog.keepsake.api.request.UpdateLetterRequest;
import com.mylog.keepsake.api.request.UpdateWinRequest;
import com.mylog.keepsake.api.response.AchievementResponse;
import com.mylog.keepsake.api.response.AchievementsResponse;
import com.mylog.keepsake.api.response.EarnedAchievementsResponse;
import com.mylog.keepsake.api.response.KeepsakePreferencesResponse;
import com.mylog.keepsake.api.response.LetterResponse;
import com.mylog.keepsake.api.response.LetterSummaryResponse;
import com.mylog.keepsake.api.response.LettersResponse;
import com.mylog.keepsake.api.response.MotivationResponse;
import com.mylog.keepsake.api.response.WinResponse;
import com.mylog.keepsake.api.response.WinsResponse;
import com.mylog.keepsake.application.AchievementService;
import com.mylog.keepsake.application.FutureLetterService;
import com.mylog.keepsake.application.JournalWinService;
import com.mylog.keepsake.application.SmallWinService;
import com.mylog.keepsake.application.query.LetterView;
import com.mylog.keepsake.application.query.MotivationView;
import com.mylog.keepsake.application.query.WinPage;
import com.mylog.keepsake.application.query.WinView;
import com.mylog.platform.security.CurrentUserProvider;
import com.mylog.platform.web.InvalidRequestException;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/keepsakes")
@SecurityRequirement(name = "bearerAuth")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class KeepsakeController {
    private final FutureLetterService letters;
    private final SmallWinService wins;
    private final JournalWinService journalWins;
    private final AchievementService achievements;
    private final CurrentUserProvider current;

    public KeepsakeController(FutureLetterService letters, SmallWinService wins, JournalWinService journalWins,
                              AchievementService achievements,
                              CurrentUserProvider current) {
        this.letters = letters;
        this.wins = wins;
        this.journalWins = journalWins;
        this.achievements = achievements;
        this.current = current;
    }

    @GetMapping("/letters")
    public LettersResponse letters() {
        return new LettersResponse(letters.list(user()).stream().map(LetterSummaryResponse::from).toList());
    }

    @PostMapping("/letters")
    public ResponseEntity<LetterResponse> create(@Valid @RequestBody CreateLetterRequest request) {
        LetterView view = letters.create(user(), request.title(), request.body(), request.openOn());
        return ResponseEntity.created(URI.create("/api/v1/keepsakes/letters/" + view.letter().id()))
                .eTag(etag(view)).body(LetterResponse.from(view));
    }

    @PostMapping("/letters/{id}:open")
    public ResponseEntity<LetterResponse> open(@PathVariable UUID id, @RequestBody OpenLetterRequest request) {
        LetterView view = letters.open(user(), id, Boolean.TRUE.equals(request.early()));
        return ResponseEntity.ok().eTag(etag(view)).body(LetterResponse.from(view));
    }

    @PostMapping("/letters/{id}:dismiss-card")
    public ResponseEntity<Void> dismissDueCard(@PathVariable UUID id) {
        letters.dismissDueCard(user(), id);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/letters/{id}")
    public ResponseEntity<LetterResponse> update(@PathVariable UUID id, @RequestHeader("If-Match") String ifMatch,
                                                 @Valid @RequestBody UpdateLetterRequest request) {
        LetterView view = letters.update(user(), id, request.title(), request.body(), request.openOn(),
                Boolean.TRUE.equals(request.anytime()), version(ifMatch));
        return ResponseEntity.ok().eTag(etag(view)).body(LetterResponse.from(view));
    }

    @DeleteMapping("/letters/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        letters.delete(user(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/wins")
    public WinsResponse wins(@RequestParam(required = false) String cursor, @RequestParam(defaultValue = "20") int limit) {
        WinPage page = wins.list(user(), cursor, limit);
        return new WinsResponse(page.items().stream().map(WinResponse::from).toList(), page.nextCursor());
    }

    @PostMapping("/wins")
    public ResponseEntity<WinResponse> createWin(@Valid @RequestBody CreateWinRequest request) {
        WinView view = wins.create(user(), request.text(), request.occurredOn(), request.journalEntryId());
        return ResponseEntity.created(URI.create("/api/v1/keepsakes/wins/" + view.id()))
                .eTag(etag(view.version())).body(WinResponse.from(view));
    }

    @PatchMapping("/wins/{id}")
    public ResponseEntity<WinResponse> updateWin(@PathVariable UUID id, @RequestHeader("If-Match") String ifMatch,
                                                 @Valid @RequestBody UpdateWinRequest request) {
        WinView view = wins.update(user(), id, request.text(), request.occurredOn(), request.journalEntryId(),
                Boolean.TRUE.equals(request.unlinkEntry()), version(ifMatch));
        return ResponseEntity.ok().eTag(etag(view.version())).body(WinResponse.from(view));
    }

    @DeleteMapping("/wins/{id}")
    public ResponseEntity<Void> deleteWin(@PathVariable UUID id) {
        wins.delete(user(), id);
        return ResponseEntity.noContent().build();
    }

    /** Read-only list for places that should not use up the "newly earned" announcement. */
    @GetMapping("/achievements")
    public EarnedAchievementsResponse achievements() {
        return new EarnedAchievementsResponse(achievements.list(user()).stream().map(AchievementResponse::from).toList());
    }

    @PostMapping("/achievements:refresh")
    public AchievementsResponse refreshAchievements() {
        return AchievementsResponse.from(achievements.refresh(user()));
    }

    @GetMapping("/motivation")
    public ResponseEntity<MotivationResponse> motivation() {
        MotivationView view = achievements.motivation(user());
        return ResponseEntity.ok().eTag(etag(view.version())).body(MotivationResponse.from(view));
    }

    /** The first save uses version 0. */
    @PutMapping("/motivation")
    public ResponseEntity<MotivationResponse> saveMotivation(@RequestHeader("If-Match") String ifMatch,
                                                             @Valid @RequestBody SaveMotivationRequest request) {
        MotivationView view = achievements.saveMotivation(user(), request.text(), version(ifMatch));
        return ResponseEntity.ok().eTag(etag(view.version())).body(MotivationResponse.from(view));
    }

    @GetMapping("/preferences")
    public KeepsakePreferencesResponse preferences() {
        return new KeepsakePreferencesResponse(letters.dueCardEnabled(user()), journalWins.available());
    }

    @PutMapping("/preferences")
    public KeepsakePreferencesResponse updatePreferences(@Valid @RequestBody UpdateKeepsakePreferencesRequest request) {
        letters.setDueCardEnabled(user(), request.letterDueCard());
        return new KeepsakePreferencesResponse(request.letterDueCard(), journalWins.available());
    }

    private UUID user() { return current.requireCurrent().userId(); }
    private static String etag(LetterView view) { return etag(view.letter().version()); }
    private static String etag(long version) { return "\"" + version + "\""; }
    private static long version(String value) {
        if (value == null || !value.matches("(?:0|[1-9][0-9]{0,17}|\"(?:0|[1-9][0-9]{0,17})\")"))
            throw new InvalidRequestException();
        return Long.parseLong(value.replace("\"", ""));
    }
}
