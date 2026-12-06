package io.snortexware.sisflow.controllers;

import io.snortexware.sisflow.dto.CreateSprintRequest;
import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/sprints")
@RequiredArgsConstructor
public class SprintController {
    private final SprintRepository sprints;
    private final ProjectRepository projects;
    private final TenantRepository tenants;
    private final TenantContext tenant;
    private final TicketRepository tickets;
    private final TeamRepository teams;

    @GetMapping
    public List<Sprint> list() {
        return sprints.findByTenantIdOrderByCreatedAtDesc(tenant.getCurrentTenant());
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Sprint> create(@Valid @RequestBody CreateSprintRequest request) {
        UUID tenantId = tenant.getCurrentTenant();
        Project project = request.getProjectId() == null ? null : projects.findByIdAndTenantId(request.getProjectId(), tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
        Team team = request.getTeamId() == null ? (project == null ? null : project.getDefaultTeam()) :
                teams.findByIdAndTenantId(request.getTeamId(), tenantId)
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Team not found"));
        Tenant workspace = tenants.findById(tenantId).orElseThrow();
        java.time.LocalDate start = request.getStartsAt() == null ? java.time.LocalDate.now() : request.getStartsAt();
        java.time.LocalDate end = request.getEndsAt() == null ? start.plusDays(13) : request.getEndsAt();
        if (end.isBefore(start)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sprint end must be after its start");
        Sprint sprint = Sprint.builder().tenant(workspace).project(project).team(team).name(request.getName().trim())
                .goal(request.getGoal()).startsAt(start).endsAt(end)
                .state(Sprint.State.PLANNED).build();
        return ResponseEntity.status(HttpStatus.CREATED).body(sprints.save(sprint));
    }

    @PutMapping("/{id}/state")
    @Transactional
    public Sprint changeState(@PathVariable UUID id, @RequestBody java.util.Map<String, String> body) {
        Sprint sprint = sprints.findByIdAndTenantId(id, tenant.getCurrentTenant())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Sprint not found"));
        Sprint.State state = Sprint.State.valueOf(body.getOrDefault("state", "").toUpperCase());
        if (state == Sprint.State.ACTIVE) {
            sprints.findActiveInContext(tenant.getCurrentTenant(), sprint.getProject() == null ? null : sprint.getProject().getId(),
                            sprint.getTeam() == null ? null : sprint.getTeam().getId(), Sprint.State.ACTIVE)
                    .filter(active -> !active.getId().equals(id))
                    .ifPresent(active -> { throw new ResponseStatusException(HttpStatus.CONFLICT, "Another sprint is active"); });
            List<Ticket> committed = tickets.findByTenantAndSprint(tenant.getCurrentTenant(), id);
            sprint.setCommittedItems(committed.size());
            sprint.setCommittedPoints(committed.stream().map(Ticket::getStoryPoints).filter(java.util.Objects::nonNull).mapToInt(Integer::intValue).sum());
            if (sprint.getStartsAt() == null || sprint.getStartsAt().isAfter(java.time.LocalDate.now())) sprint.setStartsAt(java.time.LocalDate.now());
        }
        if (state == Sprint.State.COMPLETED) {
            List<Ticket> committed = tickets.findByTenantAndSprint(tenant.getCurrentTenant(), id);
            List<Ticket> completed = committed.stream().filter(item -> item.getStatus() != null && item.getStatus().isClosed()).toList();
            sprint.setCompletedItems(completed.size());
            sprint.setCompletedPoints(completed.stream().map(Ticket::getStoryPoints).filter(java.util.Objects::nonNull).mapToInt(Integer::intValue).sum());
            sprint.setEndsAt(java.time.LocalDate.now());
            committed.stream().filter(item -> item.getStatus() == null || !item.getStatus().isClosed()).forEach(item -> item.setSprint(null));
            tickets.saveAll(committed);
        }
        sprint.setState(state);
        return sprints.save(sprint);
    }
}
