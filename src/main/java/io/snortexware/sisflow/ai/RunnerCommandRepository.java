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

public interface RunnerCommandRepository extends JpaRepository<RunnerCommand, UUID> {
    Optional<RunnerCommand> findByIdAndTenantId(UUID id, UUID tenantId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "-2"))
    @Query("select c from RunnerCommand c where c.tenantId = :tenantId and c.status = io.snortexware.sisflow.ai.RunnerCommand.Status.PENDING " +
           "and c.createdAt > :notBefore and (" +
           " (c.targetTokenId = :tokenId and (c.targetRunner is null or lower(c.targetRunner) = :runner))" +
           " or (c.targetTokenId is null and (:anyUser = true or c.userId = :userId) and lower(c.host) in :hosts " +
           "     and (:anyCustomer = true or c.customerId is null or c.customerId = :customerId))) order by c.createdAt asc")
    List<RunnerCommand> findClaimable(@Param("tenantId") UUID tenantId, @Param("tokenId") UUID tokenId, @Param("runner") String runner,
                                      @Param("userId") UUID userId, @Param("anyUser") boolean anyUser,
                                      @Param("hosts") java.util.Collection<String> hosts,
                                      @Param("customerId") UUID customerId, @Param("anyCustomer") boolean anyCustomer,
                                      @Param("notBefore") OffsetDateTime notBefore, Pageable pageable);
}
