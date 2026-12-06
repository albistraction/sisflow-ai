package io.snortexware.sisflow.repositories;
import io.snortexware.sisflow.entities.QueryDefinition;import org.springframework.data.jpa.repository.*;import java.util.*;
public interface QueryDefinitionRepository extends JpaRepository<QueryDefinition,UUID>{
 @Query("SELECT q FROM QueryDefinition q WHERE q.tenant.id=:tenantId AND (q.owner.id=:userId OR q.shared=true) ORDER BY q.pinned DESC,q.name")List<QueryDefinition> available(UUID tenantId,UUID userId);
 Optional<QueryDefinition> findByIdAndTenantId(UUID id,UUID tenantId);
}
