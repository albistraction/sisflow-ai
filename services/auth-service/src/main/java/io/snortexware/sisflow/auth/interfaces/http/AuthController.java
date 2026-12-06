package io.snortexware.sisflow.auth.interfaces.http;

import io.snortexware.sisflow.auth.application.AuthApplicationService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@Validated
@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthApplicationService authApplicationService;
    private final AuthCookieService authCookieService;

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@Valid @RequestBody LoginRequest request, HttpServletRequest httpRequest) {
        Map<String, Object> tokens = authApplicationService.signIn(request.email(), request.password(), httpRequest);
        HttpHeaders headers = new HttpHeaders();
        authCookieService.addAuthCookies(
                headers,
                (String) tokens.get("accessToken"),
                authApplicationService.accessTokenLifetime(),
                (String) tokens.get("refreshToken"),
                authApplicationService.refreshTokenLifetime()
        );

        return ResponseEntity.ok()
                .headers(headers)
                .body(Map.of("status", "authenticated", "expiresIn", tokens.get("expiresIn")));
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.ok(authApplicationService.signUp(request.email(), request.password(), request.fullName(), request.organizationName(), request.workspaceSlug()));
    }

    @GetMapping("/confirm-email")
    public ResponseEntity<Map<String, Object>> confirmEmail(@RequestParam String token) {
        Map<String, Object> tokens = authApplicationService.confirmEmail(token);
        HttpHeaders headers = new HttpHeaders();
        authCookieService.addAuthCookies(
                headers,
                (String) tokens.get("accessToken"),
                authApplicationService.accessTokenLifetime(),
                (String) tokens.get("refreshToken"),
                authApplicationService.refreshTokenLifetime()
        );

        return ResponseEntity.ok()
                .headers(headers)
                .body(Map.of("status", "authenticated", "expiresIn", tokens.get("expiresIn")));
    }

    @PostMapping("/resend-confirmation")
    public ResponseEntity<Void> resendConfirmation(@Valid @RequestBody EmailRequest request) {
        authApplicationService.resendConfirmation(request.email());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Void> requestPasswordReset(@Valid @RequestBody EmailRequest request) {
        authApplicationService.requestPasswordReset(request.email());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/reset-password/confirm")
    public ResponseEntity<Void> confirmPasswordReset(@Valid @RequestBody PasswordResetRequest request) {
        authApplicationService.resetPassword(request.token(), request.password());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/refresh")
    public ResponseEntity<Map<String, Object>> refresh(@RequestBody(required = false) Map<String, String> body, HttpServletRequest request) {
        String refreshToken = authCookieService.resolveRefreshToken(request);
        if ((refreshToken == null || refreshToken.isBlank()) && body != null) {
            refreshToken = body.get("refreshToken");
        }
        if (refreshToken == null || refreshToken.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "refreshToken required"));
        }
        Map<String, Object> tokens = authApplicationService.refresh(refreshToken);
        HttpHeaders headers = new HttpHeaders();
        authCookieService.addAuthCookies(
                headers,
                (String) tokens.get("accessToken"),
                authApplicationService.accessTokenLifetime(),
                (String) tokens.get("refreshToken"),
                authApplicationService.refreshTokenLifetime()
        );

        return ResponseEntity.ok()
                .headers(headers)
                .body(Map.of("status", "authenticated", "expiresIn", tokens.get("expiresIn")));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        authApplicationService.logout(authCookieService.resolveRefreshToken(request));
        HttpHeaders headers = new HttpHeaders();
        authCookieService.clearAuthCookies(headers);
        return ResponseEntity.noContent().headers(headers).build();
    }

    public record LoginRequest(@Email @NotBlank @Size(max=320) String email, @NotBlank @Size(max=128) String password) {}
    public record RegisterRequest(@Email @NotBlank @Size(max=320) String email,
                                  @NotBlank @Size(min=12,max=128) String password,
                                  @NotBlank @Size(max=160) String fullName,
                                  @NotBlank @Size(max=160) String organizationName,
                                  @Size(max=50) String workspaceSlug) {}
    public record EmailRequest(@Email @NotBlank @Size(max=320) String email) {}
    public record PasswordResetRequest(@NotBlank @Size(max=200) String token,
                                       @NotBlank @Size(min=12,max=128) String password) {}
}
