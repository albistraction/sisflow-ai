package io.snortexware.sisflow.repositories;
import io.snortexware.sisflow.entities.Label;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.*;
public interface LabelRepository extends JpaRepository<Label, UUID> {
    List<Label> findByTenantIdOrderByName(UUID tenantId);
    Optional<Label> findByIdAndTenantId(UUID id, UUID tenantId);
}
