package io.snortexware.sisflow.auth.application;

import io.snortexware.sisflow.auth.application.port.NotificationPort;
import io.snortexware.sisflow.auth.application.port.TenantResolutionPort;
import io.snortexware.sisflow.auth.application.port.TokenPort;
import io.snortexware.sisflow.auth.domain.model.EmailConfirmationToken;
import io.snortexware.sisflow.auth.domain.model.PasswordResetToken;
import io.snortexware.sisflow.auth.domain.model.RefreshToken;
import io.snortexware.sisflow.auth.domain.model.Tenant;
import io.snortexware.sisflow.auth.domain.model.UserAccount;
import io.snortexware.sisflow.auth.interfaces.http.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

@Service
@RequiredArgsConstructor
public class AuthApplicationService {

    private final AuthPersistence authPersistence;
    private final TokenPort tokenPort;
    private final NotificationPort notificationPort;
    private final TenantResolutionPort tenantResolutionPort;
    private final PasswordEncoder passwordEncoder;
    private final LoginAttemptApplicationService loginAttemptApplicationService;
    private final WorkspaceBootstrapService workspaceBootstrapService;

    @Value("${jwt.refresh-expiration-days:30}")
    private long refreshExpirationDays;

    @Value("${jwt.expiration-ms:3600000}")
    private long accessExpirationMs;

    @Value("${email.confirmation.expiration-hours:24}")
    private long confirmationExpirationHours;
    @Value("${app.trust-host-header:false}") private boolean trustHostHeader;
    @Value("${app.trust-proxy-headers:false}") private boolean trustProxyHeaders;
    private final SecureRandom secureRandom = new SecureRandom();

    @Transactional
    public Map<String, Object> signIn(String email, String password, HttpServletRequest request) {
        String ipAddress = clientIp(request);
        loginAttemptApplicationService.validateLoginAttempt(email, ipAddress);

        UserAccount user = authPersistence.findUserByEmailWithTenant(email).orElseThrow(() -> {
            loginAttemptApplicationService.recordLoginAttempt(email, ipAddress, false);
            return ApiException.badRequest();
        });

        var requestTenant = tenantResolutionPort.resolve(request);
        if (requestTenant.isPresent()) {
            if (user.getTenant() == null || !user.getTenant().getId().equals(requestTenant.get().getId())) {
                loginAttemptApplicationService.recordLoginAttempt(email, ipAddress, false);
                throw ApiException.badRequest();
            }
        } else if ((trustHostHeader && user.getTenant() != null) || (user.getTenant() == null && !authPersistence.hasSystemAdminRole(user.getId()))) {
            loginAttemptApplicationService.recordLoginAttempt(email, ipAddress, false);
            throw ApiException.badRequest();
        }

        if (user.getPasswordHash() == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            loginAttemptApplicationService.recordLoginAttempt(email, ipAddress, false);
            throw ApiException.badRequest();
        }
        if (!user.isEmailConfirmed()) {
            loginAttemptApplicationService.recordLoginAttempt(email, ipAddress, false);
            throw ApiException.forbidden();
        }

        loginAttemptApplicationService.recordLoginAttempt(email, ipAddress, true);
        UUID tenantId = user.getTenant() != null ? user.getTenant().getId() : null;
        return issueTokens(user.getId(), tenantId);
    }

    @Transactional
    public Map<String, Object> signUp(String email, String password, String fullName, String organizationName, String requestedSlug) {
        if (authPersistence.findUserByEmail(email).isPresent()) {
            return Map.of("status", "pending_confirmation");
        }

        String baseSlug = slug(requestedSlug == null || requestedSlug.isBlank() ? organizationName : requestedSlug);
        String slug = baseSlug; int suffix = 2;
        while (authPersistence.findTenantByDomain(slug).isPresent()) slug = baseSlug + "-" + suffix++;
        Tenant workspace = new Tenant(); workspace.setId(UUID.randomUUID()); workspace.setName(organizationName.trim());
        workspace.setDomain(slug); workspace.setStatus(Tenant.Status.active); workspace.setCreatedAt(OffsetDateTime.now());
        workspace = authPersistence.saveTenant(workspace);

        UserAccount user = new UserAccount();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setName(fullName);
        user.setTenant(workspace);
        user.setRole(UserAccount.Role.admin);
        user.setType(UserAccount.UserType.admin);
        user.setEmailConfirmed(false);
        user.setCreatedAt(OffsetDateTime.now());
        authPersistence.saveUser(user);
        workspaceBootstrapService.createDefaults(workspace.getId(), user.getId(), organizationName.trim());

        notificationPort.publishConfirmationEmail(email, issueConfirmationToken(user.getId()));
        return Map.of("status", "pending_confirmation", "workspaceSlug", slug);
    }

    @Transactional
    public Map<String, Object> confirmEmail(String token) {
        EmailConfirmationToken confirmationToken = authPersistence.findEmailConfirmationToken(hashToken(token))
                .orElseThrow(ApiException::badRequest);

        if (confirmationToken.isUsed() || confirmationToken.getExpiresAt().isBefore(OffsetDateTime.now())) {
            throw ApiException.badRequest();
        }

        UserAccount user = authPersistence.findUserByIdWithTenant(confirmationToken.getUserId())
                .orElseThrow(ApiException::notFound);

        user.setEmailConfirmed(true);
        authPersistence.saveUser(user);
        confirmationToken.setUsed(true);
        authPersistence.saveEmailConfirmationToken(confirmationToken);

        UUID tenantId = user.getTenant() != null ? user.getTenant().getId() : null;
        return issueTokens(user.getId(), tenantId);
    }

    @Transactional
    public void resendConfirmation(String email) {
        authPersistence.findUserByEmail(email).ifPresent(user -> {
            if (!user.isEmailConfirmed()) {
                authPersistence.deleteEmailConfirmationTokensByUserId(user.getId());
                notificationPort.publishConfirmationEmail(email, issueConfirmationToken(user.getId()));
            }
        });
    }

    @Transactional
    public void requestPasswordReset(String email) {
        authPersistence.findUserByEmail(email).ifPresent(user -> {
            authPersistence.deletePasswordResetTokensByUserId(user.getId());
            PasswordResetToken token = new PasswordResetToken();
            token.setUserId(user.getId());
            String rawToken = newOpaqueToken();
            token.setToken(hashToken(rawToken));
            token.setExpiresAt(OffsetDateTime.now().plusHours(1));
            token.setUsed(false);
            token.setCreatedAt(OffsetDateTime.now());
            authPersistence.savePasswordResetToken(token);
            notificationPort.publishPasswordResetEmail(email, rawToken);
        });
    }

    @Transactional
    public void resetPassword(String token, String newPassword) {
        PasswordResetToken passwordResetToken = authPersistence.findPasswordResetToken(hashToken(token))
                .orElseThrow(ApiException::badRequest);

        if (passwordResetToken.isUsed() || passwordResetToken.getExpiresAt().isBefore(OffsetDateTime.now())) {
            throw ApiException.badRequest();
        }

        UserAccount user = authPersistence.findUserByIdWithTenant(passwordResetToken.getUserId())
                .orElseThrow(ApiException::notFound);

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        authPersistence.saveUser(user);
        passwordResetToken.setUsed(true);
        authPersistence.savePasswordResetToken(passwordResetToken);
    }

    @Transactional
    public Map<String, Object> refresh(String rawRefreshToken) {
        RefreshToken refreshToken = authPersistence.findRefreshToken(hashToken(rawRefreshToken))
                .orElseThrow(ApiException::unauthorized);

        if (refreshToken.getExpiresAt().isBefore(OffsetDateTime.now())) {
            authPersistence.deleteRefreshToken(refreshToken);
            throw ApiException.unauthorized();
        }

        authPersistence.deleteRefreshToken(refreshToken);
        UUID tenantId = authPersistence.findUserByIdWithTenant(refreshToken.getUserId())
                .map(user -> user.getTenant() != null ? user.getTenant().getId() : null)
                .orElse(null);
        return issueTokens(refreshToken.getUserId(), tenantId);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }

        authPersistence.findRefreshToken(hashToken(rawRefreshToken))
                .ifPresent(authPersistence::deleteRefreshToken);
    }

    private String issueConfirmationToken(UUID userId) {
        EmailConfirmationToken token = new EmailConfirmationToken();
        token.setUserId(userId);
        String rawToken = newOpaqueToken();
        token.setToken(hashToken(rawToken));
        token.setExpiresAt(OffsetDateTime.now().plusHours(confirmationExpirationHours));
        token.setUsed(false);
        token.setCreatedAt(OffsetDateTime.now());
        authPersistence.saveEmailConfirmationToken(token);
        return rawToken;
    }

    private String slug(String value) {
        String normalized = java.text.Normalizer.normalize(value == null ? "workspace" : value, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-|-$", "");
        return normalized.isBlank() ? "workspace-" + UUID.randomUUID().toString().substring(0,8) : normalized.substring(0,Math.min(50,normalized.length()));
    }

    private Map<String, Object> issueTokens(UUID userId, UUID tenantId) {
        String accessToken = tokenPort.generateAccessToken(userId, tenantId);

        RefreshToken refreshToken = new RefreshToken();
        refreshToken.setUserId(userId);
        String rawRefreshToken = newOpaqueToken();
        refreshToken.setToken(hashToken(rawRefreshToken));
        refreshToken.setExpiresAt(OffsetDateTime.now().plusDays(refreshExpirationDays));
        refreshToken.setCreatedAt(OffsetDateTime.now());
        authPersistence.saveRefreshToken(refreshToken);

        return Map.of(
                "accessToken", accessToken,
                "refreshToken", rawRefreshToken,
                "expiresIn", 3600
        );
    }

    public Duration accessTokenLifetime() {
        return Duration.ofMillis(accessExpirationMs);
    }

    public Duration refreshTokenLifetime() {
        return Duration.ofDays(refreshExpirationDays);
    }

    private String clientIp(HttpServletRequest request) {
        if (trustProxyHeaders) {
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && realIp.matches("^[0-9a-fA-F:.]{3,45}$")) return realIp;
        }
        return request.getRemoteAddr();
    }

    private String newOpaqueToken() {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String hashToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) throw ApiException.badRequest();
        try {
            return Base64.getUrlEncoder().withoutPadding().encodeToString(
                    MessageDigest.getInstance("SHA-256").digest(rawToken.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("SHA-256 unavailable", exception);
        }
    }
}
