package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface AgentRunEventRepository extends JpaRepository<AgentRunEvent, Long> {
    List<AgentRunEvent> findTop500ByRunIdAndIdGreaterThanOrderByIdAsc(UUID runId, Long afterId);
    boolean existsByRunIdAndStepIndexAndKind(UUID runId, Integer stepIndex, String kind);
}
