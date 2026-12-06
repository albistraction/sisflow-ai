package io.snortexware.sisflow.repositories;
import io.snortexware.sisflow.entities.Notification;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;
public interface NotificationRepository extends JpaRepository<Notification, UUID> {
    List<Notification> findTop100ByUserIdAndTenantIdOrderByCreatedAtDesc(UUID userId, UUID tenantId);
    Optional<Notification> findByIdAndUserIdAndTenantId(UUID id, UUID userId, UUID tenantId);
    long countByUserIdAndTenantIdAndReadAtIsNull(UUID userId, UUID tenantId);
    @Modifying @Query("UPDATE Notification n SET n.readAt = CURRENT_TIMESTAMP WHERE n.user.id = :userId AND n.tenant.id = :tenantId AND n.readAt IS NULL")
    int markAllRead(@Param("userId") UUID userId, @Param("tenantId") UUID tenantId);
}
