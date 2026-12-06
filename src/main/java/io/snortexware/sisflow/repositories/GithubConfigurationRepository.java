package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.GithubConfiguration;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;
import java.util.List;

public interface GithubConfigurationRepository extends JpaRepository<GithubConfiguration, UUID> {
    Optional<GithubConfiguration> findByProjectId(UUID projectId);
    Optional<GithubConfiguration> findByProjectIdAndProject_System_Customer_Tenant_Id(UUID projectId, UUID tenantId);
    Optional<GithubConfiguration> findByIdAndProject_System_Customer_Tenant_Id(UUID id, UUID tenantId);
    List<GithubConfiguration> findByProject_System_Customer_Tenant_Id(UUID tenantId);
}
