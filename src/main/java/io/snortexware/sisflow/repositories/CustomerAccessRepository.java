package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.CustomerAccess;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;
import java.util.Optional;

public interface CustomerAccessRepository extends JpaRepository<CustomerAccess, UUID> {
    List<CustomerAccess> findByCustomerIdOrderByCreatedAtAsc(UUID customerId);
    List<CustomerAccess> findByCustomerIdAndCustomer_Tenant_IdOrderByCreatedAtAsc(UUID customerId, UUID tenantId);
    Optional<CustomerAccess> findByIdAndCustomerIdAndCustomer_Tenant_Id(UUID id, UUID customerId, UUID tenantId);
}
