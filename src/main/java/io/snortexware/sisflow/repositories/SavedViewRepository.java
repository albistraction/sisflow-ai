package io.snortexware.sisflow.repositories;
import io.snortexware.sisflow.entities.SavedView;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;
public interface SavedViewRepository extends JpaRepository<SavedView,UUID>{
 @Query("SELECT v FROM SavedView v WHERE v.tenant.id=:tenantId AND (v.owner.id=:userId OR v.shared=true) ORDER BY v.name")
 List<SavedView> available(@Param("tenantId")UUID tenantId,@Param("userId")UUID userId);
 Optional<SavedView> findByIdAndTenantId(UUID id,UUID tenantId);
}
