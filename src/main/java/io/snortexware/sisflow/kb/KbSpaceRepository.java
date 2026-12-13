package io.snortexware.sisflow.kb;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface KbSpaceRepository extends JpaRepository<KbSpace, UUID> {
    Optional<KbSpace> findByTenantIdAndProjectId(UUID tenantId, UUID projectId);
    List<KbSpace> findByTenantId(UUID tenantId);
    /** Public pages: the slug is the only key; callers must still check publicEnabled. */
    Optional<KbSpace> findByPublicSlug(String publicSlug);
}
