package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AdoConnectionRepository extends JpaRepository<AdoConnection, UUID> {
    List<AdoConnection> findByTenantIdOrderByCreatedAtDesc(UUID tenantId);
    Optional<AdoConnection> findByIdAndTenantId(UUID id, UUID tenantId);
}
