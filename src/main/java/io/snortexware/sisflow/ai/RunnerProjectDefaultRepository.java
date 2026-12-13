package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RunnerProjectDefaultRepository extends JpaRepository<RunnerProjectDefault, UUID> {
    List<RunnerProjectDefault> findByTenantIdAndUserId(UUID tenantId, UUID userId);
    Optional<RunnerProjectDefault> findByTenantIdAndUserIdAndProjectId(UUID tenantId, UUID userId, UUID projectId);
}
