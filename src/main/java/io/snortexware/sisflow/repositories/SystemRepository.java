package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.System;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;
import java.util.Optional;

public interface SystemRepository extends JpaRepository<System, UUID> {
    List<System> findByCustomerId(UUID customerId);
    List<System> findByCustomer_Tenant_Id(UUID tenantId);
    List<System> findByCustomerIdAndCustomer_Tenant_Id(UUID customerId, UUID tenantId);
    Optional<System> findByIdAndCustomer_Tenant_Id(UUID id, UUID tenantId);
}
