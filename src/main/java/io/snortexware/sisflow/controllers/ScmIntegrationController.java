package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.dto.CreateScmIntegrationRequest;
import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.services.SecretCryptoService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/integrations")
@RequiredArgsConstructor
public class ScmIntegrationController {
    private final ScmIntegrationRepository integrations;
    private final TenantRepository tenants;
    private final ProjectRepository projects;
    private final TenantContext tenant;
    private final SecretCryptoService crypto;

    @GetMapping public List<ScmIntegration> list() {
        return integrations.findByTenantIdOrderByCreatedAtDesc(tenant.getCurrentTenant());
    }

    @PostMapping @Transactional
    public ResponseEntity<ScmIntegration> create(@Valid @RequestBody CreateScmIntegrationRequest request) {
        UUID tenantId = tenant.getCurrentTenant();
        Project project = request.getProjectId() == null ? null : projects.findByIdAndTenantId(request.getProjectId(), tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
        ScmIntegration integration = ScmIntegration.builder()
                .tenant(tenants.findById(tenantId).orElseThrow()).project(project)
                .provider(request.getProvider()).baseUrl(request.getBaseUrl())
                .repositoryOwner(request.getRepositoryOwner()).repositoryName(request.getRepositoryName())
                .accessTokenEncrypted(crypto.encrypt(request.getAccessToken())).webhookSecret(crypto.encrypt(request.getWebhookSecret()))
                .enabled(true).build();
        return ResponseEntity.status(HttpStatus.CREATED).body(integrations.save(integration));
    }

    @DeleteMapping("/{id}") @Transactional
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        ScmIntegration integration = integrations.findByIdAndTenantId(id, tenant.getCurrentTenant())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Integration not found"));
        integrations.delete(integration);
        return ResponseEntity.noContent().build();
    }
}
