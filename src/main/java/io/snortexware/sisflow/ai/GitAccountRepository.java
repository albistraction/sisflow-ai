package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GitAccountRepository extends JpaRepository<GitAccount, UUID> {
    List<GitAccount> findByTenantIdAndUserIdOrderByCreatedAtAsc(UUID tenantId, UUID userId);
    Optional<GitAccount> findByIdAndTenantId(UUID id, UUID tenantId);
    Optional<GitAccount> findByTenantIdAndUserIdAndHost(UUID tenantId, UUID userId, String host);
    List<GitAccount> findByTenantIdAndHost(UUID tenantId, String host);
}
