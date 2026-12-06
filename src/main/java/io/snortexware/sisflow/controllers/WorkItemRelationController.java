package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.services.AuthorizationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@RestController @RequestMapping("/work-items/{ticketId}/relations") @RequiredArgsConstructor
public class WorkItemRelationController {
    private final WorkItemRelationRepository relations; private final TicketRepository tickets; private final TenantRepository tenants; private final UserProfileRepository profiles; private final TenantContext tenant; private final AuthorizationService authorization;
    public record RelationRequest(@NotNull UUID targetTicketId, @NotNull WorkItemRelation.Type relationType) {}
    @GetMapping public List<WorkItemRelation> list(@PathVariable UUID ticketId) {
        Ticket ticket = tickets.findByIdAndTenantId(ticketId, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        authorization.validateCanViewTicket(tenant.getCurrentUser(), ticket);
        return relations.findForTicket(ticketId, tenant.getCurrentTenant());
    }
    @PostMapping @Transactional public ResponseEntity<WorkItemRelation> create(@PathVariable UUID ticketId, @Valid @RequestBody RelationRequest request) {
        UUID tenantId = tenant.getCurrentTenant();
        Ticket source = tickets.findByIdAndTenantId(ticketId, tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        Ticket target = tickets.findByIdAndTenantId(request.targetTicketId(), tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        authorization.validateCanUpdateTicket(tenant.getCurrentUser(), source);
        authorization.validateCanViewTicket(tenant.getCurrentUser(), target);
        if (source.getId().equals(target.getId())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A work item cannot relate to itself");
        WorkItemRelation relation = WorkItemRelation.builder().tenant(tenants.findById(tenantId).orElseThrow()).source(source).target(target)
                .relationType(request.relationType()).createdBy(profiles.findByIdAndTenant_Id(tenant.getCurrentUser(), tenantId).orElseThrow()).build();
        return ResponseEntity.status(HttpStatus.CREATED).body(relations.save(relation));
    }
    @DeleteMapping("/{relationId}") @Transactional public ResponseEntity<Void> delete(@PathVariable UUID ticketId, @PathVariable UUID relationId) {
        WorkItemRelation relation = relations.findByIdAndTenantId(relationId, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (!relation.getSource().getId().equals(ticketId) && !relation.getTarget().getId().equals(ticketId)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        Ticket requestedTicket = relation.getSource().getId().equals(ticketId) ? relation.getSource() : relation.getTarget();
        authorization.validateCanUpdateTicket(tenant.getCurrentUser(), requestedTicket);
        relations.delete(relation); return ResponseEntity.noContent().build();
    }
}
