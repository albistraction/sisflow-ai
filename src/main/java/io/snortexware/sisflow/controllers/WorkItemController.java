package io.snortexware.sisflow.controllers;
import io.snortexware.sisflow.dto.PatchWorkItemRequest;
import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.services.NotificationService;
import io.snortexware.sisflow.services.AuthorizationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.time.OffsetDateTime;
import java.util.*;

@RestController @RequestMapping("/work-items") @RequiredArgsConstructor
public class WorkItemController {
    private final TicketRepository tickets; private final TicketStatusConfigRepository statuses; private final UserProfileRepository profiles;
    private final ProjectRepository projects; private final SprintRepository sprints; private final TenantContext tenant; private final NotificationService notifications;
    private final TeamRepository teams;
    private final AuthorizationService authorization;

    @PatchMapping("/{id}") @Transactional
    public Ticket patch(@PathVariable UUID id, @Valid @RequestBody PatchWorkItemRequest request) {
        UUID tenantId = tenant.getCurrentTenant(); Ticket item = tickets.findByIdAndTenantId(id, tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        authorization.validateCanUpdateTicket(tenant.getCurrentUser(), item);
        UserProfile actor = profiles.findByIdAndTenant_Id(tenant.getCurrentUser(), tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED)); TicketStatusConfig previousStatus = item.getStatus(); UserProfile previousAssignee = item.getAssignedTo();
        if (request.getTitle() != null) { if (request.getTitle().isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Title is required"); item.setTitle(request.getTitle().trim()); }
        if (request.getDescription() != null) item.setDescription(request.getDescription());
        if (request.getPriority() != null) item.setPriority(request.getPriority()); if (request.getType() != null) item.setType(request.getType());
        if (request.getStatusId() != null) {
            TicketStatusConfig targetStatus = statuses.findByIdAndTenantId(request.getStatusId(), tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status not found"));
            UUID currentTeamId=item.getTeam()==null?null:item.getTeam().getId();
            if(targetStatus.getTeam()!=null&&!targetStatus.getTeam().getId().equals(currentTeamId))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Status belongs to another team workflow");
            if ((item.getStatus() == null || !targetStatus.getId().equals(item.getStatus().getId())) && targetStatus.getWipLimit() != null
                    && tickets.countInStatusAndTeam(tenantId, targetStatus.getId(),currentTeamId) >= targetStatus.getWipLimit()) throw new ResponseStatusException(HttpStatus.CONFLICT, "WIP limit reached for " + targetStatus.getName());
            item.setStatus(targetStatus);
            if(Boolean.TRUE.equals(targetStatus.getPauseSla()) && item.getSlaPausedAt()==null)item.setSlaPausedAt(OffsetDateTime.now());
            if(!Boolean.TRUE.equals(targetStatus.getPauseSla()) && item.getSlaPausedAt()!=null){item.setSlaPausedMinutes((item.getSlaPausedMinutes()==null?0:item.getSlaPausedMinutes())+java.time.Duration.between(item.getSlaPausedAt(),OffsetDateTime.now()).toMinutes());item.setSlaPausedAt(null);}
        }
        if (Boolean.TRUE.equals(request.getClearAssignee())) item.setAssignedTo(null); else if (request.getAssignedToId() != null) item.setAssignedTo(profiles.findByIdAndTenant_Id(request.getAssignedToId(), tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Assignee not found")));
        if (Boolean.TRUE.equals(request.getClearProject())) item.setProject(null); else if (request.getProjectId() != null) item.setProject(projects.findByIdAndTenantId(request.getProjectId(), tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Project not found")));
        if (Boolean.TRUE.equals(request.getClearSprint())) item.setSprint(null); else if (request.getSprintId() != null) item.setSprint(sprints.findByIdAndTenantId(request.getSprintId(), tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sprint not found")));
        if(request.getWorkItemKind()!=null)item.setWorkItemKind(request.getWorkItemKind());
        if (Boolean.TRUE.equals(request.getClearParent())) item.setParent(null); else if (request.getParentId() != null) { Ticket parent = tickets.findByIdAndTenantId(request.getParentId(), tenantId).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Parent not found")); if (parent.getId().equals(id)||!canParent(parent.getWorkItemKind(),item.getWorkItemKind())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid hierarchy: parent must be above the child"); item.setParent(parent); }
        if(Boolean.TRUE.equals(request.getClearTeam()))item.setTeam(null);else if(request.getTeamId()!=null)item.setTeam(teams.findByIdAndTenantId(request.getTeamId(),tenantId).orElseThrow(()->new ResponseStatusException(HttpStatus.BAD_REQUEST,"Team not found")));
        if (request.getStoryPoints() != null) { if (request.getStoryPoints() < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST); item.setStoryPoints(request.getStoryPoints()); }
        if (request.getEstimateMinutes() != null) { if (request.getEstimateMinutes() < 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST); item.setEstimateMinutes(request.getEstimateMinutes()); }
        if (request.getStartDate() != null) item.setStartDate(request.getStartDate()); if (request.getDueDate() != null) item.setDueDate(request.getDueDate());
        if (item.getStartDate() != null && item.getDueDate() != null && item.getDueDate().isBefore(item.getStartDate())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Due date must be after start date");
        if (request.getHealth() != null) item.setHealth(request.getHealth()); if (request.getArchived() != null) item.setArchivedAt(request.getArchived() ? OffsetDateTime.now() : null);
        if(request.getSeverity()!=null)item.setSeverity(request.getSeverity());if(request.getImpact()!=null)item.setImpact(request.getImpact());
        if(request.getCardColor()!=null){if(!request.getCardColor().matches("^#[0-9A-Fa-f]{6}$"))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid card color");item.setCardColor(request.getCardColor());}
        if(request.getCardIcon()!=null)item.setCardIcon(request.getCardIcon());if(request.getEnvironmentName()!=null)item.setEnvironmentName(request.getEnvironmentName());
        if(request.getReproductionSteps()!=null)item.setReproductionSteps(request.getReproductionSteps());if(request.getAcceptanceCriteria()!=null)item.setAcceptanceCriteria(request.getAcceptanceCriteria());if(request.getResolutionSummary()!=null)item.setResolutionSummary(request.getResolutionSummary());
        if(item.getParent()!=null&&!canParent(item.getParent().getWorkItemKind(),item.getWorkItemKind()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid hierarchy for the selected item kind");
        if(item.getParent()!=null&&item.getProject()!=null&&item.getParent().getProject()!=null&&!item.getProject().getId().equals(item.getParent().getProject().getId()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Parent belongs to another project");
        if(item.getStatus()!=null&&item.getStatus().getTeam()!=null&&(item.getTeam()==null||!item.getStatus().getTeam().getId().equals(item.getTeam().getId())))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Status belongs to another team workflow");
        if(item.getSprint()!=null&&item.getTeam()!=null&&item.getSprint().getTeam()!=null&&!item.getTeam().getId().equals(item.getSprint().getTeam().getId()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Sprint belongs to another team");
        if(item.getSprint()!=null&&item.getProject()!=null&&item.getSprint().getProject()!=null&&!item.getProject().getId().equals(item.getSprint().getProject().getId()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Sprint belongs to another project");
        Ticket saved = tickets.save(item);
        if (saved.getAssignedTo() != null && (previousAssignee == null || !saved.getAssignedTo().getId().equals(previousAssignee.getId()))) { notifications.subscribe(saved, saved.getAssignedTo()); notifications.notifyUser(saved.getAssignedTo(), actor, saved, Notification.Type.ASSIGNED, "SF-" + saved.getCode() + " assigned to you", saved.getTitle()); }
        if (saved.getStatus() != null && (previousStatus == null || !saved.getStatus().getId().equals(previousStatus.getId()))) notifications.notifySubscribers(saved, actor, Notification.Type.STATUS_CHANGED, "SF-" + saved.getCode() + " moved to " + saved.getStatus().getName(), saved.getTitle());
        return saved;
    }

    @GetMapping("/{id}/children") public List<Ticket> children(@PathVariable UUID id) {
        Ticket parent = tickets.findByIdAndTenantId(id, tenant.getCurrentTenant()).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        authorization.validateCanViewTicket(tenant.getCurrentUser(), parent);
        return tickets.findActiveByTenant(tenant.getCurrentTenant()).stream()
                .filter(item -> item.getParent() != null && item.getParent().getId().equals(id))
                .filter(this::canCurrentUserView)
                .toList();
    }

    @GetMapping("/roadmap")
    public List<Ticket> roadmap() {
        return tickets.findRoadmapItems(tenant.getCurrentTenant()).stream().filter(this::canCurrentUserView).toList();
    }
    private boolean canCurrentUserView(Ticket item) {
        UUID userId = tenant.getCurrentUser();
        if (authorization.isDeveloperOrAbove(userId)) return true;
        return item.getCreatedBy() != null && userId.equals(item.getCreatedBy().getId())
                || item.getAssignedTo() != null && userId.equals(item.getAssignedTo().getId());
    }
    private boolean canParent(Ticket.WorkItemKind p,Ticket.WorkItemKind c){return level(p)>level(c);}private int level(Ticket.WorkItemKind k){if(k==null)return 0;return switch(k){case INITIATIVE->5;case EPIC->4;case FEATURE->3;case STORY,INCIDENT,REQUEST,CHANGE->2;case TASK,BUG->1;};}
}
