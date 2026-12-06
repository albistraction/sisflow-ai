package io.snortexware.sisflow.repositories;
import io.snortexware.sisflow.entities.Team;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.*;
public interface TeamRepository extends JpaRepository<Team,UUID>{
 List<Team> findByTenantIdAndActiveTrueOrderByName(UUID tenantId);
 Optional<Team> findByIdAndTenantId(UUID id,UUID tenantId);
 boolean existsByTenantIdAndSlug(UUID tenantId,String slug);
}
