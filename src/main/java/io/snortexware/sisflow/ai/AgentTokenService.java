package io.snortexware.sisflow.ai;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

@Service
public class AgentTokenService {
    public static final String PREFIX = "sfa_";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final AgentTokenRepository tokens;

    public AgentTokenService(AgentTokenRepository tokens) {
        this.tokens = tokens;
    }

    public record IssuedToken(AgentToken token, String plaintext) {}

    @Transactional
    public IssuedToken issue(UUID tenantId, UUID userId, String name, boolean tenantWide, Integer expiresInDays) {
        return issue(tenantId, userId, name, tenantWide, expiresInDays, null);
    }

    @Transactional
    public IssuedToken issue(UUID tenantId, UUID userId, String name, boolean tenantWide, Integer expiresInDays, UUID customerId) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String plaintext = PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        AgentToken token = AgentToken.builder()
                .tenantId(tenantId).userId(userId).name(name.trim()).tenantWide(tenantWide).customerId(customerId)
                .tokenPrefix(plaintext.substring(0, 12)).tokenHash(hash(plaintext))
                .expiresAt(expiresInDays == null || expiresInDays <= 0 ? null : OffsetDateTime.now().plusDays(expiresInDays))
                .build();
        return new IssuedToken(tokens.save(token), plaintext);
    }

    public Optional<AgentToken> resolve(String plaintext) {
        if (plaintext == null || !plaintext.startsWith(PREFIX) || plaintext.length() > 100) return Optional.empty();
        return tokens.findByTokenHash(hash(plaintext)).filter(AgentToken::isActive);
    }

    @Transactional
    public void touch(AgentToken token, String host) {
        OffsetDateTime now = OffsetDateTime.now();
        if (token.getLastUsedAt() != null && token.getLastUsedAt().isAfter(now.minusMinutes(1))
                && java.util.Objects.equals(host, token.getLastUsedHost())) return;
        token.setLastUsedAt(now);
        token.setLastUsedHost(host == null ? null : host.substring(0, Math.min(255, host.length())));
        tokens.save(token);
    }

    public static boolean looksLikeAgentToken(String value) {
        return value != null && value.startsWith(PREFIX);
    }

    static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
