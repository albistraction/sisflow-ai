package io.snortexware.sisflow.kb;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface KbDocumentRepository extends JpaRepository<KbDocument, UUID> {
    Optional<KbDocument> findByIdAndTenantIdAndSpaceId(UUID id, UUID tenantId, UUID spaceId);
    Optional<KbDocument> findByTenantIdAndSpaceIdAndPath(UUID tenantId, UUID spaceId, String path);
    List<KbDocument> findByTenantIdAndSpaceIdAndDeletedFalseOrderByPathAsc(UUID tenantId, UUID spaceId);
    List<KbDocument> findByTenantIdAndSpaceIdAndPendingExportTrueOrderByPathAsc(UUID tenantId, UUID spaceId);
    long countByTenantIdAndSpaceIdAndDeletedFalse(UUID tenantId, UUID spaceId);

    @Query("""
            select d from KbDocument d where d.tenantId = :tenantId and d.spaceId in :spaceIds and d.deleted = false
            and (lower(d.title) like :q or lower(d.path) like :q or lower(d.content) like :q)
            order by case when lower(d.title) like :q then 0 when lower(d.path) like :q then 1 else 2 end, d.path""")
    List<KbDocument> search(@Param("tenantId") UUID tenantId, @Param("spaceIds") List<UUID> spaceIds,
                            @Param("q") String likePattern, Pageable page);
}
