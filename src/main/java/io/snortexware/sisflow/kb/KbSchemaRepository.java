package io.snortexware.sisflow.kb;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface KbSchemaRepository extends JpaRepository<KbSchema, UUID> {
    Optional<KbSchema> findFirstByTenantIdAndSpaceIdAndDatabaseNameOrderByVersionDesc(UUID tenantId, UUID spaceId, String databaseName);
    List<KbSchema> findTop100ByTenantIdAndSpaceIdOrderByCreatedAtDesc(UUID tenantId, UUID spaceId);
}
