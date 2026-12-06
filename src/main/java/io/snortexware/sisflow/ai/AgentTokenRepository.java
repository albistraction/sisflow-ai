package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentTokenRepository extends JpaRepository<AgentToken, UUID> {
    Optional<AgentToken> findByTokenHash(String tokenHash);
    List<AgentToken> findByTenantIdAndUserIdOrderByCreatedAtDesc(UUID tenantId, UUID userId);
    List<AgentToken> findByTenantIdOrderByCreatedAtDesc(UUID tenantId);
    Optional<AgentToken> findByIdAndTenantId(UUID id, UUID tenantId);
}
