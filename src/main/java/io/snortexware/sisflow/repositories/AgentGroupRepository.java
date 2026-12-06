package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.AgentGroup;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;
import java.util.Optional;

public interface AgentGroupRepository extends JpaRepository<AgentGroup, UUID> {
    List<AgentGroup> findByTenant_Id(UUID tenantId);
    Optional<AgentGroup> findByIdAndTenant_Id(UUID id, UUID tenantId);
}
