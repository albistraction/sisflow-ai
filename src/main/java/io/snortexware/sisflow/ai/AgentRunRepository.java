package io.snortexware.sisflow.ai;

import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentRunRepository extends JpaRepository<AgentRun, UUID> {
    Optional<AgentRun> findByIdAndTenantId(UUID id, UUID tenantId);
    List<AgentRun> findByTenantIdOrderByCreatedAtDesc(UUID tenantId, Pageable pageable);
    List<AgentRun> findByTenantIdAndTicketIdOrderByCreatedAtDesc(UUID tenantId, UUID ticketId);
    List<AgentRun> findByTenantIdAndPrChecksStatusIsNotNullOrderByCreatedAtDesc(UUID tenantId, Pageable pageable);
    List<AgentRun> findByTenantIdAndStartedByAndStatusInOrderByCreatedAtDesc(UUID tenantId, UUID startedBy, List<AgentRun.Status> statuses);

    /** Oldest queued run visible to a runner. SKIP LOCKED lets several runners poll concurrently without double claims. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "-2"))
    @Query("select r from AgentRun r where r.tenantId = :tenantId and r.status = io.snortexware.sisflow.ai.AgentRun.Status.QUEUED " +
           "and (:anyUser = true or r.startedBy = :userId) " +
           "and (:anyCustomer = true or r.customerId is null or r.customerId = :customerId) order by r.createdAt asc")
    List<AgentRun> findClaimable(@Param("tenantId") UUID tenantId, @Param("userId") UUID userId, @Param("anyUser") boolean anyUser,
                                 @Param("customerId") UUID customerId, @Param("anyCustomer") boolean anyCustomer, Pageable pageable);

    /** Runs a machine is busy with (token + runner name, as recorded when it claimed them). */
    long countByClaimedByTokenIdAndRunnerHostIgnoreCaseAndStatusIn(UUID tokenId, String runnerHost, java.util.Collection<AgentRun.Status> statuses);

    @Query("select r from AgentRun r where r.status in (io.snortexware.sisflow.ai.AgentRun.Status.CLAIMED, io.snortexware.sisflow.ai.AgentRun.Status.RUNNING) " +
           "and r.heartbeatAt < :cutoff")
    List<AgentRun> findStale(@Param("cutoff") OffsetDateTime cutoff);
}
