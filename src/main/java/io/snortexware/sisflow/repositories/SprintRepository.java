package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.Sprint;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SprintRepository extends JpaRepository<Sprint, UUID> {
    List<Sprint> findByTenantIdOrderByCreatedAtDesc(UUID tenantId);
    Optional<Sprint> findByIdAndTenantId(UUID id, UUID tenantId);
    Optional<Sprint> findByTenantIdAndState(UUID tenantId, Sprint.State state);
    @Query("select s from Sprint s where s.tenant.id=:tenantId and s.state=:state and " +
           "((:projectId is null and s.project is null) or s.project.id=:projectId) and " +
           "((:teamId is null and s.team is null) or s.team.id=:teamId)")
    Optional<Sprint> findActiveInContext(@Param("tenantId") UUID tenantId, @Param("projectId") UUID projectId,
                                         @Param("teamId") UUID teamId, @Param("state") Sprint.State state);
}
