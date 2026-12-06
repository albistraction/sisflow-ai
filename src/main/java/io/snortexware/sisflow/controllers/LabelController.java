package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@RestController @RequestMapping("/labels") @RequiredArgsConstructor
public class LabelController {
    private final LabelRepository labels; private final TicketRepository tickets; private final TenantRepository tenants; private final TenantContext tenant;
    public record LabelRequest(@NotBlank String name, @Pattern(regexp = "^#[0-9A-Fa-f]{6}$") String color, String description) {}

    @GetMapping public List<Label> list() { return labels.findByTenantIdOrderByName(tenant.getCurrentTenant()); }
    @PostMapping @Transactional public ResponseEntity<Label> create(@Valid @RequestBody LabelRequest request) {
        Label label = Label.builder().tenant(tenants.findById(tenant.getCurrentTenant()).orElseThrow()).name(request.name().trim())
                .color(request.color() == null ? "#64748B" : request.color()).description(request.description()).build();
        return ResponseEntity.status(HttpStatus.CREATED).body(labels.save(label));
    }
    @PutMapping("/{id}") @Transactional public Label update(@PathVariable UUID id, @Valid @RequestBody LabelRequest request) {
        Label label = labels.findByIdAndTenantId(id, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        label.setName(request.name().trim()); if (request.color() != null) label.setColor(request.color()); label.setDescription(request.description()); return labels.save(label);
    }
    @DeleteMapping("/{id}") @Transactional public ResponseEntity<Void> delete(@PathVariable UUID id) {
        Label label = labels.findByIdAndTenantId(id, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        labels.delete(label); return ResponseEntity.noContent().build();
    }
    @PutMapping("/{labelId}/items/{ticketId}") @Transactional public Ticket attach(@PathVariable UUID labelId, @PathVariable UUID ticketId) {
        UUID tenantId = tenant.getCurrentTenant(); Ticket ticket = tickets.findByIdAndTenantId(ticketId, tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        Label label = labels.findByIdAndTenantId(labelId, tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        ticket.getLabels().add(label); return tickets.save(ticket);
    }
    @DeleteMapping("/{labelId}/items/{ticketId}") @Transactional public Ticket detach(@PathVariable UUID labelId, @PathVariable UUID ticketId) {
        Ticket ticket = tickets.findByIdAndTenantId(ticketId, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        ticket.getLabels().removeIf(label -> label.getId().equals(labelId)); return tickets.save(ticket);
    }
}
