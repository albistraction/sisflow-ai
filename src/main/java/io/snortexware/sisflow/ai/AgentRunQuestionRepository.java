package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentRunQuestionRepository extends JpaRepository<AgentRunQuestion, UUID> {
    Optional<AgentRunQuestion> findByIdAndRunIdAndTenantId(UUID id, UUID runId, UUID tenantId);
    List<AgentRunQuestion> findByRunIdAndTenantIdOrderByAskedAtAsc(UUID runId, UUID tenantId);
    long countByRunId(UUID runId);
}
