package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GitAccountRepository extends JpaRepository<GitAccount, UUID> {
    List<GitAccount> findByTenantIdAndUserIdOrderByCreatedAtAsc(UUID tenantId, UUID userId);
    Optional<GitAccount> findByIdAndTenantId(UUID id, UUID tenantId);
    /** The default account of a user on a host: the oldest one. */
    Optional<GitAccount> findFirstByTenantIdAndUserIdAndHostOrderByCreatedAtAsc(UUID tenantId, UUID userId, String host);
    Optional<GitAccount> findFirstByTenantIdAndUserIdAndHostAndNameIgnoreCase(UUID tenantId, UUID userId, String host, String name);
    List<GitAccount> findByTenantIdAndHost(UUID tenantId, String host);
}
