package io.snortexware.sisflow.repositories;

import io.snortexware.sisflow.entities.Customer;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CustomerRepository extends JpaRepository<Customer, UUID> {
    Optional<Customer> findByDocument(String document);
    Optional<Customer> findByDocumentAndTenant_Id(String document, UUID tenantId);
    List<Customer> findByTenant_Id(UUID tenantId);
    boolean existsByLogoUrlAndTenant_Id(String logoUrl, UUID tenantId);
    Optional<Customer> findByIdAndTenant_Id(UUID id,UUID tenantId);
}
