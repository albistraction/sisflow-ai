package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.ScmIntegration;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ScmIntegrationRepository extends JpaRepository<ScmIntegration, UUID> {
    List<ScmIntegration> findByTenantIdOrderByCreatedAtDesc(UUID tenantId);
    Optional<ScmIntegration> findByIdAndTenantId(UUID id, UUID tenantId);
    Optional<ScmIntegration> findByTenantIdAndSlug(UUID tenantId, String slug);
    List<ScmIntegration> findByTenantIdAndProjectIdOrderByCreatedAtAsc(UUID tenantId, UUID projectId);
}
