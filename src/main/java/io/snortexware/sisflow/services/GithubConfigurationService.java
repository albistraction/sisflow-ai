package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateGithubConfigurationRequest;
import io.snortexware.sisflow.dto.UpdateGithubConfigurationRequest;
import io.snortexware.sisflow.entities.GithubConfiguration;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.repositories.GithubConfigurationRepository;
import io.snortexware.sisflow.repositories.ProjectRepository;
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
public class GithubConfigurationService {

    private final GithubConfigurationRepository githubConfigurationRepository;
    private final ProjectRepository projectRepository;
    private final TenantContext tenantContext;
    private final SecretCryptoService crypto;

    @Transactional
    @CacheEvict(value = "githubConfigurations", allEntries = true)
    public GithubConfiguration create(CreateGithubConfigurationRequest request) {
        UUID tenantId = tenantContext.getCurrentTenant();
        Project project = projectRepository.findByIdAndTenantId(request.getProjectId(), tenantId).orElseThrow(AppException::badRequest);
        if (githubConfigurationRepository.findByProjectIdAndProject_System_Customer_Tenant_Id(request.getProjectId(), tenantId).isPresent()) {
            throw AppException.conflict();
        }

        GithubConfiguration config = GithubConfiguration.builder()
                .project(project)
                .webhookSecret(crypto.encrypt(request.getWebhookSecret()))
                .enabled(request.getEnabled() != null ? request.getEnabled() : true)
                .build();

        return githubConfigurationRepository.save(config);
    }

    @Cacheable(value = "githubConfigurations", key = "@cacheKeyService.tenantKey('all')")
    public List<GithubConfiguration> list() {
        return githubConfigurationRepository.findByProject_System_Customer_Tenant_Id(tenantContext.getCurrentTenant());
    }

    @Cacheable(value = "githubConfigurations", key = "@cacheKeyService.tenantKey('id', #id)")
    public GithubConfiguration getById(UUID id) {
        return githubConfigurationRepository.findByIdAndProject_System_Customer_Tenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
    }

    @Cacheable(value = "githubConfigurations", key = "@cacheKeyService.tenantKey('project', #projectId)")
    public GithubConfiguration getByProject(UUID projectId) {
        return githubConfigurationRepository.findByProjectIdAndProject_System_Customer_Tenant_Id(projectId, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
    }

    @Transactional
    @CacheEvict(value = "githubConfigurations", allEntries = true)
    public GithubConfiguration update(UUID id, UpdateGithubConfigurationRequest request) {
        GithubConfiguration config = githubConfigurationRepository.findByIdAndProject_System_Customer_Tenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        if (request.getWebhookSecret() != null) {
            config.setWebhookSecret(crypto.encrypt(request.getWebhookSecret()));
        }
        if (request.getEnabled() != null) {
            config.setEnabled(request.getEnabled());
        }
        return githubConfigurationRepository.save(config);
    }

    @Transactional
    @CacheEvict(value = "githubConfigurations", allEntries = true)
    public void delete(UUID id) {
        GithubConfiguration config = githubConfigurationRepository.findByIdAndProject_System_Customer_Tenant_Id(id, tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        githubConfigurationRepository.delete(config);
    }
}
