package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;

import java.util.List;
import java.util.UUID;

public interface RunnerPreferenceRepository extends JpaRepository<RunnerPreference, UUID> {
    List<RunnerPreference> findByTenantIdAndUserIdOrderByPositionAsc(UUID tenantId, UUID userId);
    @Modifying void deleteByTenantIdAndUserId(UUID tenantId, UUID userId);
}
