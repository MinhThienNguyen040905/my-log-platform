package com.mylog.keepsake.api;

import com.mylog.keepsake.api.request.CreateLetterRequest;
import com.mylog.keepsake.api.request.OpenLetterRequest;
import com.mylog.keepsake.api.request.UpdateKeepsakePreferencesRequest;
import com.mylog.keepsake.api.request.UpdateLetterRequest;
import com.mylog.keepsake.api.response.KeepsakePreferencesResponse;
import com.mylog.keepsake.api.response.LetterResponse;
import com.mylog.keepsake.api.response.LetterSummaryResponse;
import com.mylog.keepsake.api.response.LettersResponse;
import com.mylog.keepsake.application.FutureLetterService;
import com.mylog.keepsake.application.query.LetterView;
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
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/keepsakes")
@SecurityRequirement(name = "bearerAuth")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class KeepsakeController {
    private final FutureLetterService letters;
    private final CurrentUserProvider current;

    public KeepsakeController(FutureLetterService letters, CurrentUserProvider current) {
        this.letters = letters;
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

    @GetMapping("/preferences")
    public KeepsakePreferencesResponse preferences() {
        return new KeepsakePreferencesResponse(letters.dueCardEnabled(user()));
    }

    @PutMapping("/preferences")
    public KeepsakePreferencesResponse updatePreferences(@Valid @RequestBody UpdateKeepsakePreferencesRequest request) {
        letters.setDueCardEnabled(user(), request.letterDueCard());
        return new KeepsakePreferencesResponse(request.letterDueCard());
    }

    private UUID user() { return current.requireCurrent().userId(); }
    private static String etag(LetterView view) { return "\"" + view.letter().version() + "\""; }
    private static long version(String value) {
        if (value == null || !value.matches("(?:0|[1-9][0-9]{0,17}|\"(?:0|[1-9][0-9]{0,17})\")"))
            throw new InvalidRequestException();
        return Long.parseLong(value.replace("\"", ""));
    }
}
