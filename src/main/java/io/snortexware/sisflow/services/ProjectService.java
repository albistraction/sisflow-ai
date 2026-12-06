package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateProjectRequest;
import io.snortexware.sisflow.dto.UpdateProjectRequest;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.entities.System;
import io.snortexware.sisflow.entities.TicketStatusConfig;
import io.snortexware.sisflow.repositories.ProjectRepository;
import io.snortexware.sisflow.repositories.SystemRepository;
import io.snortexware.sisflow.repositories.TicketStatusConfigRepository;
import io.snortexware.sisflow.repositories.TenantRepository;
import io.snortexware.sisflow.repositories.TeamRepository;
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
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final SystemRepository systemRepository;
    private final TicketStatusConfigRepository ticketStatusConfigRepository;
    private final TenantContext tenantContext;
    private final TenantRepository tenantRepository;
    private final TeamRepository teamRepository;

    @Transactional
    @CacheEvict(value = "projects", allEntries = true)
    public Project create(CreateProjectRequest request) {
        UUID tenantId = tenantContext.getCurrentTenant();
        System system = systemRepository.findByIdAndCustomer_Tenant_Id(request.getSystemId(), tenantId).orElseThrow(AppException::badRequest);

        TicketStatusConfig pullRequestStatus = null;
        if (request.getPullRequestStatusId() != null) {
            pullRequestStatus = ticketStatusConfigRepository.findByIdAndTenantId(request.getPullRequestStatusId(), tenantId)
                    .orElseThrow(AppException::badRequest);
        }

        Project project = Project.builder()
                .tenant(tenantRepository.findById(tenantId).orElseThrow(AppException::notFound))
                .projectKey(projectKey(request.getProjectKey(), request.getName()))
                .color(request.getColor() == null ? "#2563EB" : request.getColor())
                .icon(request.getIcon() == null ? "folder-git-2" : request.getIcon())
                .defaultTeam(request.getDefaultTeamId() == null ? null : teamRepository.findByIdAndTenantId(request.getDefaultTeamId(),tenantId).orElseThrow(AppException::badRequest))
                .supportEnabled(request.getSupportEnabled() == null || request.getSupportEnabled())
                .deliveryEnabled(request.getDeliveryEnabled() == null || request.getDeliveryEnabled())
                .name(request.getName())
                .description(request.getDescription())
                .system(system)
                .githubRepository(request.getGithubRepository())
                .githubOwner(request.getGithubOwner())
                .pullRequestStatus(pullRequestStatus)
                .status(Project.Status.active)
                .build();

        return projectRepository.save(project);
    }

    @Cacheable(value = "projects", key = "@cacheKeyService.tenantKey('all')")
    public List<Project> list() {
        return projectRepository.findByTenantId(tenantContext.getCurrentTenant());
    }

    @Cacheable(value = "projects", key = "@cacheKeyService.tenantKey('id', #id)")
    public Project getById(UUID id) {
        return projectRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
    }

    @Cacheable(value = "projects", key = "@cacheKeyService.tenantKey('system', #systemId)")
    public List<Project> listBySystem(UUID systemId) {
        systemRepository.findByIdAndCustomer_Tenant_Id(systemId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        return projectRepository.findBySystemIdAndSystem_Customer_Tenant_Id(systemId, tenantContext.getCurrentTenant());
    }

    @Transactional
    @CacheEvict(value = "projects", allEntries = true)
    public Project update(UUID id, UpdateProjectRequest request) {
        Project project = projectRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);

        if (request.getPullRequestStatusId() != null) {
            project.setPullRequestStatus(ticketStatusConfigRepository.findByIdAndTenantId(request.getPullRequestStatusId(), tenantContext.getCurrentTenant())
                    .orElseThrow(AppException::badRequest));
        }

        project.setName(request.getName());
        if(request.getProjectKey()!=null) project.setProjectKey(projectKey(request.getProjectKey(),request.getName()));
        if(request.getColor()!=null) project.setColor(request.getColor());
        if(request.getIcon()!=null) project.setIcon(request.getIcon());
        if(request.getDefaultTeamId()!=null) project.setDefaultTeam(teamRepository.findByIdAndTenantId(request.getDefaultTeamId(),tenantContext.getCurrentTenant()).orElseThrow(AppException::badRequest));
        if(request.getSupportEnabled()!=null) project.setSupportEnabled(request.getSupportEnabled());
        if(request.getDeliveryEnabled()!=null) project.setDeliveryEnabled(request.getDeliveryEnabled());
        project.setDescription(request.getDescription());
        project.setGithubRepository(request.getGithubRepository());
        project.setGithubOwner(request.getGithubOwner());
        if (request.getStatus() != null) {
            project.setStatus(request.getStatus());
        }

        return projectRepository.save(project);
    }

    @Transactional
    @CacheEvict(value = "projects", allEntries = true)
    public void delete(UUID id) {
        Project project = projectRepository.findByIdAndTenantId(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        projectRepository.delete(project);
    }

    private String projectKey(String requested,String name){String value=(requested==null||requested.isBlank()?name:requested).toUpperCase(java.util.Locale.ROOT).replaceAll("[^A-Z0-9]","");if(value.isBlank())value="PROJECT";return value.substring(0,Math.min(12,value.length()));}
}
