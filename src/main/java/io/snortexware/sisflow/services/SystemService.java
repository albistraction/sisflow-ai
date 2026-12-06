package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateSystemRequest;
import io.snortexware.sisflow.dto.UpdateSystemRequest;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.System;
import io.snortexware.sisflow.repositories.CustomerRepository;
import io.snortexware.sisflow.repositories.SystemRepository;
import io.snortexware.sisflow.security.exceptions.AppException;
import io.snortexware.sisflow.security.TenantContext;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class SystemService {

    private final SystemRepository systemRepository;
    private final CustomerRepository customerRepository;
    private final TenantContext tenantContext;

    @Transactional
    @CacheEvict(value = "systems", allEntries = true)
    public System create(CreateSystemRequest request) {
        Customer customer = customerRepository.findByIdAndTenant_Id(request.getCustomerId(), tenantContext.getCurrentTenant()).orElseThrow(AppException::badRequest);

        System system = System.builder()
                .name(request.getName())
                .description(request.getDescription())
                .customer(customer)
                .version(request.getVersion())
                .url(request.getUrl())
                .status(System.Status.active)
                .build();

        return systemRepository.save(system);
    }

    @Cacheable(value = "systems", key = "@cacheKeyService.tenantKey('all')")
    public List<System> list() {
        return systemRepository.findByCustomer_Tenant_Id(tenantContext.getCurrentTenant());
    }

    @Cacheable(value = "systems", key = "@cacheKeyService.tenantKey('id', #id)")
    public System getById(UUID id) {
        return systemRepository.findByIdAndCustomer_Tenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
    }

    @Cacheable(value = "systems", key = "@cacheKeyService.tenantKey('customer', #customerId)")
    public List<System> listByCustomer(UUID customerId) {
        customerRepository.findByIdAndTenant_Id(customerId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        return systemRepository.findByCustomerIdAndCustomer_Tenant_Id(customerId, tenantContext.getCurrentTenant());
    }

    @Transactional
    @CacheEvict(value = "systems", allEntries = true)
    public System update(UUID id, UpdateSystemRequest request) {
        System system = systemRepository.findByIdAndCustomer_Tenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        system.setName(request.getName());
        system.setDescription(request.getDescription());
        system.setVersion(request.getVersion());
        system.setUrl(request.getUrl());
        if (request.getStatus() != null) {
            system.setStatus(request.getStatus());
        }
        return systemRepository.save(system);
    }

    @Transactional
    @CacheEvict(value = "systems", allEntries = true)
    public void delete(UUID id) {
        System system = systemRepository.findByIdAndCustomer_Tenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        systemRepository.delete(system);
    }
}
