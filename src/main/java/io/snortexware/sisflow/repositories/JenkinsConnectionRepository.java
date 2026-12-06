package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.JenkinsConnection;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface JenkinsConnectionRepository extends JpaRepository<JenkinsConnection, UUID> {
    List<JenkinsConnection> findByTenantIdOrderByName(UUID tenantId);
    Optional<JenkinsConnection> findByIdAndTenantId(UUID id, UUID tenantId);
    boolean existsByTenantIdAndNameIgnoreCase(UUID tenantId, String name);
}
