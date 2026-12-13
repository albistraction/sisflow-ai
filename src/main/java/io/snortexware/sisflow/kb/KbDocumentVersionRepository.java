package io.snortexware.sisflow.kb;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface KbDocumentVersionRepository extends JpaRepository<KbDocumentVersion, UUID> {
    List<KbDocumentVersion> findTop50ByTenantIdAndDocumentIdOrderByVersionDesc(UUID tenantId, UUID documentId);
    Optional<KbDocumentVersion> findByTenantIdAndDocumentIdAndVersion(UUID tenantId, UUID documentId, int version);
}
