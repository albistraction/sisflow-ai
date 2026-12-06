package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateAgentGroupRequest;
import io.snortexware.sisflow.dto.UpdateAgentGroupRequest;
import io.snortexware.sisflow.entities.AgentGroup;
import io.snortexware.sisflow.entities.UserProfile;
import io.snortexware.sisflow.repositories.AgentGroupRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.repositories.TenantRepository;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.security.exceptions.AppException;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AgentGroupService {

    private final AgentGroupRepository agentGroupRepository;
    private final UserProfileRepository userProfileRepository;
    private final TenantRepository tenantRepository;
    private final TenantContext tenantContext;

    @Transactional
    @CacheEvict(value = "agentGroups", allEntries = true)
    public AgentGroup create(CreateAgentGroupRequest request) {
        AgentGroup group = AgentGroup.builder()
                .tenant(tenantRepository.findById(tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound))
                .name(request.getName())
                .description(request.getDescription())
                .createdAt(OffsetDateTime.now())
                .build();
        return agentGroupRepository.save(group);
    }

    @Transactional
    @CacheEvict(value = "agentGroups", allEntries = true)
    public AgentGroup update(UUID id, UpdateAgentGroupRequest request) {
        AgentGroup group = agentGroupRepository.findByIdAndTenant_Id(id, tenantContext.getCurrentTenant())
                .orElseThrow(AppException::notFound);
        group.setName(request.getName());
        group.setDescription(request.getDescription());
        return agentGroupRepository.save(group);
    }

    @Transactional
    @CacheEvict(value = "agentGroups", allEntries = true)
    public void delete(UUID id) {
        AgentGroup group = agentGroupRepository.findByIdAndTenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        agentGroupRepository.delete(group);
    }

    @Transactional
    @CacheEvict(value = "agentGroups", allEntries = true)
    public AgentGroup addMember(UUID groupId, UUID userId) {
        UUID tenantId = tenantContext.getCurrentTenant();
        AgentGroup group = agentGroupRepository.findByIdAndTenant_Id(groupId, tenantId).orElseThrow(AppException::notFound);
        UserProfile user = userProfileRepository.findByIdAndTenant_Id(userId, tenantId).orElseThrow(AppException::notFound);
        group.getMembers().add(user);
        return agentGroupRepository.save(group);
    }

    @Transactional
    @CacheEvict(value = "agentGroups", allEntries = true)
    public AgentGroup removeMember(UUID groupId, UUID userId) {
        AgentGroup group = agentGroupRepository.findByIdAndTenant_Id(groupId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        group.getMembers().removeIf(m -> m.getId().equals(userId));
        return agentGroupRepository.save(group);
    }

    @Cacheable(value = "agentGroups", key = "@cacheKeyService.tenantKey('all')")
    public List<AgentGroup> list() {
        return agentGroupRepository.findByTenant_Id(tenantContext.getCurrentTenant());
    }
}
