package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentRunnerRepository extends JpaRepository<AgentRunner, UUID> {
    Optional<AgentRunner> findByTokenIdAndName(UUID tokenId, String name);
    Optional<AgentRunner> findByIdAndTenantId(UUID id, UUID tenantId);
    List<AgentRunner> findByTenantIdOrderByLastSeenAtDesc(UUID tenantId);
    List<AgentRunner> findByTenantIdAndUserIdOrderByCreatedAtAsc(UUID tenantId, UUID userId);
}
