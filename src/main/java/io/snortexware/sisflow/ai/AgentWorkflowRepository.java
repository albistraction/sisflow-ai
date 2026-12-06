package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentWorkflowRepository extends JpaRepository<AgentWorkflow, UUID> {
    List<AgentWorkflow> findByTenantIdOrderByNameAsc(UUID tenantId);
    Optional<AgentWorkflow> findByIdAndTenantId(UUID id, UUID tenantId);
    long countByTenantId(UUID tenantId);
}
