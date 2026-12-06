package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateSlaRequest;
import io.snortexware.sisflow.dto.UpdateSlaRequest;
import io.snortexware.sisflow.entities.Sla;
import io.snortexware.sisflow.repositories.SlaRepository;
import io.snortexware.sisflow.repositories.TenantRepository;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.security.exceptions.AppException;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class SlaService {

    private final SlaRepository slaRepository;
    private final TenantRepository tenantRepository;
    private final TenantContext tenantContext;

    @Cacheable(value = "slas", key = "@cacheKeyService.tenantKey('all')")
    public List<Sla> list() {
        return slaRepository.findByTenant_Id(tenantContext.getCurrentTenant());
    }

    @Transactional
    @CacheEvict(value = "slas", allEntries = true)
    public Sla create(CreateSlaRequest request) {
        return slaRepository.save(Sla.builder()
                .tenant(tenantRepository.findById(tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound))
                .name(request.getName())
                .responseTimeHours(request.getResponseTimeHours())
                .resolutionTimeHours(request.getResolutionTimeHours())
                .firstResponseMinutes(request.getResponseTimeHours()*60)
                .resolutionMinutes(request.getResolutionTimeHours()*60)
                .autoEscalatePercent(request.getAutoEscalatePercent() == null ? 80 : request.getAutoEscalatePercent())
                .build());
    }

    @Transactional
    @CacheEvict(value = "slas", allEntries = true)
    public Sla update(UUID id, UpdateSlaRequest request) {
        Sla sla = slaRepository.findByIdAndTenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        sla.setName(request.getName());
        sla.setResponseTimeHours(request.getResponseTimeHours());
        sla.setResolutionTimeHours(request.getResolutionTimeHours());
        sla.setFirstResponseMinutes(request.getResponseTimeHours()*60);
        sla.setResolutionMinutes(request.getResolutionTimeHours()*60);
        if (request.getAutoEscalatePercent() != null) sla.setAutoEscalatePercent(request.getAutoEscalatePercent());
        return slaRepository.save(sla);
    }
}
