package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.*;
import io.snortexware.sisflow.entities.TicketPriorityConfig;
import io.snortexware.sisflow.entities.TicketStatusConfig;
import io.snortexware.sisflow.entities.TicketTypeConfig;
import io.snortexware.sisflow.repositories.TicketPriorityConfigRepository;
import io.snortexware.sisflow.repositories.TicketStatusConfigRepository;
import io.snortexware.sisflow.repositories.TicketTypeConfigRepository;
import io.snortexware.sisflow.security.exceptions.AppException;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.entities.Tenant;
import io.snortexware.sisflow.repositories.TenantRepository;
import io.snortexware.sisflow.repositories.TeamRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ParametricConfigService {

    private final TicketStatusConfigRepository statusRepository;
    private final TicketPriorityConfigRepository priorityRepository;
    private final TicketTypeConfigRepository typeRepository;
    private final TenantRepository tenantRepository;
    private final TenantContext tenantContext;
    private final TeamRepository teamRepository;

    private Tenant currentTenant() { return tenantRepository.findById(tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound); }

    @Cacheable(value = "ticketConfigs", key = "@cacheKeyService.tenantKey('statuses')")
    public List<TicketStatusConfig> listStatuses() {
        return statusRepository.findByTenantIdOrderBySortOrder(tenantContext.getCurrentTenant());
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public TicketStatusConfig createStatus(CreateTicketStatusRequest request) {
        TicketStatusConfig entity = TicketStatusConfig.builder()
                .tenant(currentTenant())
                .name(request.getName())
                .color(request.getColor())
                .isDefault(request.isDefault())
                .isClosed(request.isClosed())
                .sortOrder(request.getSortOrder())
                .wipLimit(request.getWipLimit())
                .category(request.getCategory() == null ? TicketStatusConfig.Category.STARTED : request.getCategory())
                .team(request.getTeamId() == null ? null : teamRepository.findByIdAndTenantId(request.getTeamId(), tenantContext.getCurrentTenant()).orElseThrow(AppException::badRequest))
                .icon(request.getIcon()).cardColor(request.getCardColor())
                .pauseSla(Boolean.TRUE.equals(request.getPauseSla()))
                .build();
        return statusRepository.save(entity);
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public TicketStatusConfig updateStatus(UUID id, UpdateTicketStatusRequest request) {
        TicketStatusConfig entity = statusRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant())
                .orElseThrow(AppException::notFound);
        entity.setName(request.getName());
        entity.setColor(request.getColor());
        entity.setDefault(request.isDefault());
        entity.setClosed(request.isClosed());
        entity.setSortOrder(request.getSortOrder());
        entity.setWipLimit(request.getWipLimit());
        if (request.getCategory() != null) entity.setCategory(request.getCategory());
        entity.setTeam(request.getTeamId() == null ? null : teamRepository.findByIdAndTenantId(request.getTeamId(), tenantContext.getCurrentTenant()).orElseThrow(AppException::badRequest));
        entity.setIcon(request.getIcon());
        entity.setCardColor(request.getCardColor());
        entity.setPauseSla(Boolean.TRUE.equals(request.getPauseSla()));
        return statusRepository.save(entity);
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public void deleteStatus(UUID id) {
        if (statusRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant()).isEmpty()) throw AppException.notFound();
        if (statusRepository.existsTicketReferencingStatus(id)) throw AppException.conflict();
        statusRepository.deleteById(id);
    }

    @Cacheable(value = "ticketConfigs", key = "@cacheKeyService.tenantKey('priorities')")
    public List<TicketPriorityConfig> listPriorities() {
        return priorityRepository.findByTenantIdOrderBySortOrder(tenantContext.getCurrentTenant());
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public TicketPriorityConfig createPriority(CreateTicketPriorityRequest request) {
        TicketPriorityConfig entity = TicketPriorityConfig.builder()
                .tenant(currentTenant())
                .name(request.getName())
                .color(request.getColor())
                .slaMultiplier(request.getSlaMultiplier())
                .sortOrder(request.getSortOrder())
                .build();
        return priorityRepository.save(entity);
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public TicketPriorityConfig updatePriority(UUID id, UpdateTicketPriorityRequest request) {
        TicketPriorityConfig entity = priorityRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant())
                .orElseThrow(AppException::notFound);
        entity.setName(request.getName());
        entity.setColor(request.getColor());
        entity.setSlaMultiplier(request.getSlaMultiplier());
        entity.setSortOrder(request.getSortOrder());
        return priorityRepository.save(entity);
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public void deletePriority(UUID id) {
        if (priorityRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant()).isEmpty()) throw AppException.notFound();
        if (priorityRepository.existsTicketReferencingPriority(id)) throw AppException.conflict();
        priorityRepository.deleteById(id);
    }

    @Cacheable(value = "ticketConfigs", key = "@cacheKeyService.tenantKey('types')")
    public List<TicketTypeConfig> listTypes() {
        return typeRepository.findByTenantIdOrderByName(tenantContext.getCurrentTenant());
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public TicketTypeConfig createType(CreateTicketTypeRequest request) {
        TicketTypeConfig entity = TicketTypeConfig.builder()
                .tenant(currentTenant())
                .name(request.getName())
                .icon(request.getIcon())
                .description(request.getDescription())
                .build();
        return typeRepository.save(entity);
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public TicketTypeConfig updateType(UUID id, UpdateTicketTypeRequest request) {
        TicketTypeConfig entity = typeRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant())
                .orElseThrow(AppException::notFound);
        entity.setName(request.getName());
        entity.setIcon(request.getIcon());
        entity.setDescription(request.getDescription());
        return typeRepository.save(entity);
    }

    @Transactional
    @CacheEvict(value = "ticketConfigs", allEntries = true)
    public void deleteType(UUID id) {
        if (typeRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant()).isEmpty()) throw AppException.notFound();
        if (typeRepository.existsTicketReferencingType(id)) throw AppException.conflict();
        typeRepository.deleteById(id);
    }
}
