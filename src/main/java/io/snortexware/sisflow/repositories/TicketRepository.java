package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.entities.TicketStatusConfig;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Page;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TicketRepository extends JpaRepository<Ticket, UUID> {
    List<Ticket> findByExternalConnectionId(UUID connectionId);
    Optional<Ticket> findByExternalConnectionIdAndExternalId(UUID connectionId, String externalId);
    List<Ticket> findByCustomerId(UUID customerId);
    List<Ticket> findByAssignedToId(UUID userId);
    List<Ticket> findByStatus(TicketStatusConfig status);
    Optional<Ticket> findByCode(Long code);
    /** Children of a card. Callers reach the parent through a tenant-scoped lookup first. */
    List<Ticket> findTop50ByParent_IdOrderByCodeAsc(UUID parentId);
    Optional<Ticket> findByCodeAndCustomer_Tenant_Id(Long code, UUID tenantId);
    boolean existsByCode(Long code);
    boolean existsByCodeAndIdNot(Long code, UUID id);
    boolean existsByCodeAndCustomer_Tenant_Id(Long code, UUID tenantId);
    boolean existsByCodeAndIdNotAndCustomer_Tenant_Id(Long code, UUID id, UUID tenantId);

    @Query("SELECT COALESCE(MAX(t.code), 1000) FROM Ticket t")
    Long findMaxCode();

    @Query("SELECT t FROM Ticket t WHERE t.assignedTo.id = :userId AND t.customer.tenant.id = :tenantId ORDER BY CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END ASC, t.createdAt ASC")
    List<Ticket> findMyQueue(@Param("userId") UUID userId, @Param("tenantId") UUID tenantId);

    /** All tickets for a tenant (moderators+). */
    @Query("SELECT t FROM Ticket t WHERE t.customer.tenant.id = :tenantId")
    List<Ticket> findByTenantId(@Param("tenantId") UUID tenantId);

    /** Tickets visible to a regular user within a tenant. */
    @Query("SELECT t FROM Ticket t WHERE t.customer.tenant.id = :tenantId AND (t.createdBy.id = :userId OR t.assignedTo.id = :userId)")
    List<Ticket> findByTenantIdAndUserId(@Param("tenantId") UUID tenantId, @Param("userId") UUID userId);

    /** Tickets visible to a regular user (no tenant restriction — system admin). */
    @Query("SELECT t FROM Ticket t WHERE t.createdBy.id = :userId OR t.assignedTo.id = :userId")
    List<Ticket> findByUserId(@Param("userId") UUID userId);

    /** Single ticket by ID scoped to tenant. */
    @Query("SELECT t FROM Ticket t WHERE t.id = :id AND t.customer.tenant.id = :tenantId")
    Optional<Ticket> findByIdAndTenantId(@Param("id") UUID id, @Param("tenantId") UUID tenantId);

    @Query("SELECT t FROM Ticket t WHERE t.customer.tenant.id=:tenantId AND t.archivedAt IS NULL ORDER BY t.boardOrder,t.createdAt")
    List<Ticket> findActiveByTenant(@Param("tenantId") UUID tenantId);

    @Query("SELECT t FROM Ticket t WHERE t.customer.tenant.id=:tenantId AND t.archivedAt IS NULL AND (:visibilityUserId IS NULL OR t.createdBy.id=:visibilityUserId OR t.assignedTo.id=:visibilityUserId) AND (lower(t.title) LIKE lower(concat('%',:query,'%')) OR lower(coalesce(t.description,'')) LIKE lower(concat('%',:query,'%')) OR str(t.code) LIKE concat('%',:query,'%')) ORDER BY coalesce(t.updatedAt,t.createdAt) DESC")
    List<Ticket> search(@Param("tenantId") UUID tenantId,@Param("visibilityUserId") UUID visibilityUserId,@Param("query") String query,Pageable pageable);

    @Query("SELECT COUNT(t) FROM Ticket t WHERE t.customer.tenant.id=:tenantId AND t.status.id=:statusId AND t.archivedAt IS NULL")
    long countInStatus(@Param("tenantId") UUID tenantId,@Param("statusId") UUID statusId);

    @Query("SELECT COUNT(t) FROM Ticket t WHERE t.customer.tenant.id=:tenantId AND t.status.id=:statusId AND t.archivedAt IS NULL AND ((:teamId IS NULL AND t.team IS NULL) OR t.team.id=:teamId)")
    long countInStatusAndTeam(@Param("tenantId") UUID tenantId,@Param("statusId") UUID statusId,@Param("teamId") UUID teamId);

    @Query("SELECT t FROM Ticket t WHERE t.customer.tenant.id=:tenantId AND t.sprint.id=:sprintId")
    List<Ticket> findByTenantAndSprint(@Param("tenantId") UUID tenantId,@Param("sprintId") UUID sprintId);

    @Query("SELECT t FROM Ticket t WHERE t.customer.tenant.id=:tenantId AND t.archivedAt IS NULL AND (t.startDate IS NOT NULL OR t.dueDate IS NOT NULL) ORDER BY coalesce(t.startDate,t.dueDate),t.createdAt")
    List<Ticket> findRoadmapItems(@Param("tenantId") UUID tenantId);

    @Query("SELECT DISTINCT t FROM Ticket t LEFT JOIN t.labels l WHERE t.customer.tenant.id=:tenantId AND t.archivedAt IS NULL AND (:visibilityUserId IS NULL OR t.createdBy.id=:visibilityUserId OR t.assignedTo.id=:visibilityUserId) AND (:projectId IS NULL OR t.project.id=:projectId) AND (:teamId IS NULL OR t.team.id=:teamId) AND (:sprintId IS NULL OR t.sprint.id=:sprintId) AND (:statusId IS NULL OR t.status.id=:statusId) AND (:assigneeId IS NULL OR t.assignedTo.id=:assigneeId) AND (:kind IS NULL OR t.workItemKind=:kind) AND (:priority IS NULL OR t.priority=:priority) AND (:labelId IS NULL OR l.id=:labelId) AND (:text IS NULL OR lower(t.title) LIKE lower(concat('%',:text,'%')) OR lower(coalesce(t.description,'')) LIKE lower(concat('%',:text,'%'))) ORDER BY t.rank,t.updatedAt DESC")
    Page<Ticket> filter(@Param("tenantId")UUID tenantId,@Param("visibilityUserId")UUID visibilityUserId,@Param("projectId")UUID projectId,@Param("teamId")UUID teamId,@Param("sprintId")UUID sprintId,@Param("statusId")UUID statusId,@Param("assigneeId")UUID assigneeId,@Param("kind")Ticket.WorkItemKind kind,@Param("priority")Ticket.Priority priority,@Param("labelId")UUID labelId,@Param("text")String text,Pageable pageable);
}
