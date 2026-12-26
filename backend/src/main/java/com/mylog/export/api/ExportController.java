package com.mylog.export.api;

import com.mylog.export.api.request.AuthorizeDownloadRequest;
import com.mylog.export.api.request.CreateExportRequest;
import com.mylog.export.api.response.DownloadGrantResponse;
import com.mylog.export.api.response.ExportResponse;
import com.mylog.export.application.ExportService;
import com.mylog.identity.application.IdentityService;
import com.mylog.platform.security.CurrentUserProvider;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/exports")
@SecurityRequirement(name = "bearerAuth")
@ConditionalOnProperty(prefix = "mylog.identity", name = "enabled", havingValue = "true")
public class ExportController {
    private final ExportService exports;
    private final CurrentUserProvider current;
    private final IdentityService identity;
    public ExportController(ExportService exports, CurrentUserProvider current, IdentityService identity) {
        this.exports=exports;this.current=current;this.identity=identity;
    }
    @PostMapping public ResponseEntity<ExportResponse> create(@Valid @RequestBody CreateExportRequest request) {
        identity.checkWriteQuota(user(),"export",3,86400);
        var view=exports.request(user(),request.format());
        return ResponseEntity.accepted().body(ExportResponse.from(view));
    }
    @GetMapping("/{id}") public ExportResponse get(@PathVariable UUID id) {
        return ExportResponse.from(exports.get(user(),id));
    }
    @PostMapping("/{id}:authorize-download")
    public DownloadGrantResponse authorize(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @RequestBody AuthorizeDownloadRequest request) {
        return DownloadGrantResponse.from(exports.authorizeDownload(user(),sessionId(jwt),id,request.password()));
    }
    @GetMapping("/{id}/file") public ResponseEntity<byte[]> download(@PathVariable UUID id,
            @RequestParam long expires,@RequestParam String signature) {
        var file=exports.download(user(),id,expires,signature);
        String extension=file.format().toLowerCase(java.util.Locale.ROOT);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"mylog-export."+extension+"\"")
                .header("X-Content-Type-Options","nosniff")
                .contentType("PDF".equals(file.format())?MediaType.APPLICATION_PDF:MediaType.parseMediaType("text/csv;charset=UTF-8"))
                .body(file.bytes());
    }
    private UUID user() { return current.requireCurrent().userId(); }
    /** Session id from the JWT {@code sid} claim; null when absent or malformed. */
    private static UUID sessionId(Jwt jwt) {
        if (jwt == null || !jwt.hasClaim("sid")) return null;
        try { return UUID.fromString(jwt.getClaimAsString("sid")); }
        catch (RuntimeException ignored) { return null; }
    }
}
