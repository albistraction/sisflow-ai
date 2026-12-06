package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.Project;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID> {
    List<Project> findBySystemId(UUID systemId);
    List<Project> findBySystemIdAndSystem_Customer_Tenant_Id(UUID systemId, UUID tenantId);
    Optional<Project> findByGithubOwnerAndGithubRepository(String githubOwner, String githubRepository);
    List<Project> findAllByGithubOwnerAndGithubRepository(String githubOwner, String githubRepository);
    @org.springframework.data.jpa.repository.Query("SELECT p FROM Project p WHERE p.id=:id AND p.system.customer.tenant.id=:tenantId")
    Optional<Project> findByIdAndTenantId(UUID id,UUID tenantId);
    @org.springframework.data.jpa.repository.Query("SELECT p FROM Project p WHERE p.system.customer.tenant.id=:tenantId ORDER BY p.name")
    List<Project> findByTenantId(UUID tenantId);
}
