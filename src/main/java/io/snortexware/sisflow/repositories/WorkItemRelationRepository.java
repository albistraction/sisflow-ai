package io.snortexware.sisflow.repositories;
import io.snortexware.sisflow.entities.WorkItemRelation;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;
public interface WorkItemRelationRepository extends JpaRepository<WorkItemRelation, UUID> {
    @Query("SELECT r FROM WorkItemRelation r WHERE r.tenant.id = :tenantId AND (r.source.id = :ticketId OR r.target.id = :ticketId) ORDER BY r.createdAt")
    List<WorkItemRelation> findForTicket(@Param("ticketId") UUID ticketId, @Param("tenantId") UUID tenantId);
    Optional<WorkItemRelation> findByIdAndTenantId(UUID id, UUID tenantId);
}
