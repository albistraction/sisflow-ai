package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateInteractionRequest;
import io.snortexware.sisflow.dto.CreateTicketRequest;
import io.snortexware.sisflow.dto.TransferTicketRequest;
import io.snortexware.sisflow.dto.UpdateTicketRequest;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.Sla;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.entities.TicketStatusConfig;
import io.snortexware.sisflow.entities.UserProfile;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.entities.Sprint;
import io.snortexware.sisflow.entities.Notification;
import io.snortexware.sisflow.entities.Team;
import io.snortexware.sisflow.notifications.RabbitTicketNotificationPublisher;
import io.snortexware.sisflow.notifications.TicketNotificationMessage;
import io.snortexware.sisflow.notifications.TicketNotificationType;
import io.snortexware.sisflow.repositories.CustomerRepository;
import io.snortexware.sisflow.repositories.SlaRepository;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.repositories.TicketStatusConfigRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.repositories.ProjectRepository;
import io.snortexware.sisflow.repositories.SprintRepository;
import io.snortexware.sisflow.repositories.TeamRepository;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.security.exceptions.AppException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TicketService {

    private final TicketRepository ticketRepository;
    private final UserProfileRepository userProfileRepository;
    private final CustomerRepository customerRepository;
    private final SlaRepository slaRepository;
    private final TicketStatusConfigRepository statusRepository;
    private final AuditService auditService;
    private final TicketInteractionService ticketInteractionService;
    private final JdbcTemplate jdbcTemplate;
    private final AuthorizationService authorizationService;
    private final TenantContext tenantContext;
    private final RabbitTicketNotificationPublisher ticketNotificationPublisher;
    private final ProjectRepository projectRepository;
    private final SprintRepository sprintRepository;
    private final NotificationService notificationService;
    private final TeamRepository teamRepository;

    @Transactional
    public Ticket createTicket(CreateTicketRequest req, UUID callerId) {

        authorizationService.validateCanCreateTicket(callerId);

        UUID tenantId = tenantContext.getCurrentTenant();
        UserProfile caller = userProfileRepository.findByIdAndTenant_Id(callerId, tenantId)
                .orElseThrow(AppException::unauthorized);

        Customer customer = req.getCustomerId() == null
                ? customerRepository.findByTenant_Id(tenantId).stream().findFirst().orElseThrow(AppException::notFound)
                : customerRepository.findByIdAndTenant_Id(req.getCustomerId(), tenantId).orElseThrow(AppException::notFound);

        Sla sla = req.getSlaId() == null
                ? slaRepository.findByTenant_Id(tenantId).stream().findFirst().orElseThrow(AppException::notFound)
                : slaRepository.findByIdAndTenant_Id(req.getSlaId(), tenantId).orElseThrow(AppException::notFound);

        TicketStatusConfig defaultStatus = statusRepository.findByTenantIdOrderBySortOrder(tenantId).stream()
                .filter(TicketStatusConfig::isDefault)
                .findFirst()
                .orElseGet(() -> {
                    TicketStatusConfig newStatus = TicketStatusConfig.builder()
                            .tenant(customer.getTenant()).name("Backlog").color("#64748B")
                            .isDefault(true).category(TicketStatusConfig.Category.BACKLOG)
                            .isClosed(false)
                            .build();
                    return statusRepository.save(newStatus);
                });

        Project project = req.getProjectId() == null ? null : projectRepository.findByIdAndTenantId(req.getProjectId(), tenantId).orElseThrow(AppException::notFound);
        Sprint sprint = req.getSprintId() == null ? null : sprintRepository.findByIdAndTenantId(req.getSprintId(), tenantId).orElseThrow(AppException::notFound);
        Ticket parent = req.getParentId() == null ? null : ticketRepository.findByIdAndTenantId(req.getParentId(), tenantId).orElseThrow(AppException::notFound);
        UserProfile assignee = req.getAssignedToId() == null ? null : userProfileRepository.findByIdAndTenant_Id(req.getAssignedToId(), tenantId).orElseThrow(AppException::notFound);
        Team team = req.getTeamId()==null?(project==null?null:project.getDefaultTeam()):teamRepository.findByIdAndTenantId(req.getTeamId(),tenantId).orElseThrow(AppException::notFound);
        Ticket.WorkItemKind kind = req.getWorkItemKind()==null?defaultKind(req.getType()):req.getWorkItemKind();
        if (sprint != null) {
            if (project != null && sprint.getProject() != null && !project.getId().equals(sprint.getProject().getId())) throw AppException.badRequest();
            if (team != null && sprint.getTeam() != null && !team.getId().equals(sprint.getTeam().getId())) throw AppException.badRequest();
        }
        if (parent != null) {
            if (level(parent.getWorkItemKind()) <= level(kind)) throw AppException.badRequest();
            if (project != null && parent.getProject() != null && !project.getId().equals(parent.getProject().getId())) throw AppException.badRequest();
        }

        Ticket ticket = Ticket.builder()
                .code(generateTicketCode())
                .title(req.getTitle())
                .description(req.getDescription())
                .status(defaultStatus)
                .priority(req.getPriority())
                .type(req.getType())
                .customer(customer)
                .createdBy(caller)
                .sla(sla)
                .project(project).sprint(sprint).parent(parent).assignedTo(assignee)
                .storyPoints(req.getStoryPoints()).estimateMinutes(req.getEstimateMinutes())
                .startDate(req.getStartDate()).dueDate(req.getDueDate())
                .health(req.getHealth() == null ? Ticket.Health.ON_TRACK : req.getHealth())
                .team(team).workItemKind(kind)
                .severity(req.getSeverity()).impact(req.getImpact()).cardColor(req.getCardColor()).cardIcon(req.getCardIcon())
                .environmentName(req.getEnvironmentName()).reproductionSteps(req.getReproductionSteps()).acceptanceCriteria(req.getAcceptanceCriteria())
                .createdAt(OffsetDateTime.now())
                .build();

        Ticket saved = ticketRepository.save(ticket);
        auditService.record(saved.getId(), callerId, AuditService.TICKET_CREATED, null, saved.getId().toString());
        notificationService.subscribe(saved, caller);
        if (assignee != null) { notificationService.subscribe(saved, assignee); notificationService.notifyUser(assignee, caller, saved, Notification.Type.ASSIGNED, "SF-"+saved.getCode()+" assigned to you", saved.getTitle()); }
        return saved;
    }

    public List<Ticket> getMyQueue(UUID callerId) {
        return ticketRepository.findMyQueue(callerId, tenantContext.getCurrentTenant());
    }

    public boolean isCodeAvailable(Long code, UUID excludeId) {
        UUID tenantId = tenantContext.getCurrentTenant();
        boolean taken;
        if (tenantId != null) {
            taken = excludeId != null
                    ? ticketRepository.existsByCodeAndIdNotAndCustomer_Tenant_Id(code, excludeId, tenantId)
                    : ticketRepository.existsByCodeAndCustomer_Tenant_Id(code, tenantId);
        } else {
            taken = excludeId != null
                    ? ticketRepository.existsByCodeAndIdNot(code, excludeId)
                    : ticketRepository.existsByCode(code);
        }
        return !taken;
    }

    public List<Ticket> getTickets(UUID callerId) {
        UUID tenantId = tenantContext.getCurrentTenant();
        if (tenantId != null) {
            return authorizationService.isModeratorOrAbove(callerId)
                    ? ticketRepository.findByTenantId(tenantId)
                    : ticketRepository.findByTenantIdAndUserId(tenantId, callerId);
        }

        return authorizationService.isModeratorOrAbove(callerId)
                ? ticketRepository.findAll()
                : ticketRepository.findByUserId(callerId);
    }

    public Ticket getTicketById(UUID id, UUID callerId) {
        UUID tenantId = tenantContext.getCurrentTenant();
        Ticket ticket = tenantId != null
                ? ticketRepository.findByIdAndTenantId(id, tenantId).orElseThrow(AppException::notFound)
                : ticketRepository.findById(id).orElseThrow(AppException::notFound);

        if (!authorizationService.isModeratorOrAbove(callerId)) {
            boolean isOwner = (ticket.getCreatedBy() != null && ticket.getCreatedBy().getId().equals(callerId))
                    || (ticket.getAssignedTo() != null && ticket.getAssignedTo().getId().equals(callerId));
            if (!isOwner) throw AppException.forbidden();
        }

        return ticket;
    }

    @Transactional
    public Ticket updateTicket(UUID ticketId, UpdateTicketRequest req, UUID callerId) {
        UUID tenantId = tenantContext.getCurrentTenant();
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId, tenantId).orElseThrow(AppException::notFound);
        authorizationService.validateCanUpdateTicket(callerId, ticket);

        Customer customer = customerRepository.findByIdAndTenant_Id(req.getCustomerId(), tenantId)
                .orElseThrow(AppException::notFound);

        Sla sla = slaRepository.findByIdAndTenant_Id(req.getSlaId(), tenantId)
                .orElseThrow(AppException::notFound);

        TicketStatusConfig status = statusRepository.findByIdAndTenantId(req.getStatusId(), tenantId)
                .orElseThrow(AppException::notFound);

        TicketStatusConfig oldStatus = ticket.getStatus();
        Ticket.Priority oldPriority = ticket.getPriority();
        Ticket.TicketType oldType = ticket.getType();
        UUID oldSlaId = ticket.getSla() != null ? ticket.getSla().getId() : null;
        UUID oldAssignedToId = ticket.getAssignedTo() != null ? ticket.getAssignedTo().getId() : null;

        if (req.getCode() != null && !req.getCode().equals(ticket.getCode())) {
            if (ticketRepository.existsByCodeAndIdNotAndCustomer_Tenant_Id(req.getCode(), ticketId, tenantId))
                throw AppException.conflict();
            ticket.setCode(req.getCode());
        }

        ticket.setTitle(req.getTitle());
        ticket.setDescription(req.getDescription());
        ticket.setPrivateNotes(req.getPrivateNotes());
        ticket.setPriority(req.getPriority());
        ticket.setType(req.getType());
        ticket.setStatus(status);
        ticket.setCustomer(customer);
        ticket.setSla(sla);

        Ticket saved = ticketRepository.save(ticket);

        if (oldStatus != null && !oldStatus.getId().equals(req.getStatusId())) {
            auditService.record(ticketId, callerId, AuditService.STATUS_CHANGED,
                    oldStatus.getName(), status.getName());
        }
        if (oldPriority != req.getPriority()) {
            auditService.record(ticketId, callerId, AuditService.PRIORITY_CHANGED,
                    oldPriority != null ? oldPriority.name() : null, req.getPriority().name());
        }
        if (oldType != req.getType()) {
            auditService.record(ticketId, callerId, AuditService.TYPE_CHANGED,
                    oldType != null ? oldType.name() : null, req.getType().name());
        }
        if (!req.getSlaId().equals(oldSlaId)) {
            auditService.record(ticketId, callerId, AuditService.SLA_CHANGED,
                    oldSlaId != null ? oldSlaId.toString() : null, req.getSlaId().toString());
        }
        UUID newAssignedToId = saved.getAssignedTo() != null ? saved.getAssignedTo().getId() : null;
        if (!java.util.Objects.equals(oldAssignedToId, newAssignedToId)) {
            auditService.record(ticketId, callerId, AuditService.ASSIGNED_TO_CHANGED,
                    oldAssignedToId != null ? oldAssignedToId.toString() : null,
                    newAssignedToId != null ? newAssignedToId.toString() : null);
        }

        return saved;
    }

    @Transactional
    public Ticket transfer(UUID ticketId, UUID callerId, TransferTicketRequest request) {
        UUID tenantId = tenantContext.getCurrentTenant();
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId, tenantId).orElseThrow(AppException::notFound);
        authorizationService.validateCanUpdateTicket(callerId, ticket);
        UserProfile caller = userProfileRepository.findByIdAndTenant_Id(callerId, tenantId).orElseThrow(AppException::unauthorized);
        UserProfile targetAgent = userProfileRepository.findByIdAndTenant_Id(request.getTargetAgentId(), tenantId).orElseThrow(AppException::notFound);

        if (ticket.getGroup() != null && caller.getRole() != UserProfile.Role.admin) {
            boolean isMember = ticket.getGroup().getMembers().stream()
                    .anyMatch(m -> m.getId().equals(targetAgent.getId()));
            if (!isMember) throw AppException.badRequest();
        }

        UUID oldAssignedToId = ticket.getAssignedTo() != null ? ticket.getAssignedTo().getId() : null;

        ticket.setAssignedTo(targetAgent);
        Ticket saved = ticketRepository.save(ticket);

        auditService.record(ticketId, callerId, AuditService.TRANSFERRED,
                oldAssignedToId != null ? oldAssignedToId.toString() : null,
                request.getTargetAgentId().toString());

        if (request.getReason() != null && !request.getReason().isBlank()) {
            CreateInteractionRequest interactionRequest = new CreateInteractionRequest();
            interactionRequest.setMessage(request.getReason());
            interactionRequest.setInternal(true);
            ticketInteractionService.post(ticketId, callerId, interactionRequest);
        }

        if (!targetAgent.getId().equals(oldAssignedToId)) {
            ticketNotificationPublisher.publish(new TicketNotificationMessage(
                    TicketNotificationType.TRANSFERRED_TICKET,
                    targetAgent.getId(),
                    saved.getId(),
                    saved.getCode(),
                    saved.getTitle(),
                    request.getReason(),
                    caller.getId(),
                    caller.getName(),
                    OffsetDateTime.now()
            ));
        }

        return saved;
    }

    private Long generateTicketCode() {
        return jdbcTemplate.queryForObject("SELECT nextval('ticket_code_seq')", Long.class);
    }

    private int level(Ticket.WorkItemKind kind) { return kind == null ? 1 : switch (kind) {
        case INITIATIVE -> 5; case EPIC -> 4; case FEATURE -> 3;
        case STORY, INCIDENT, REQUEST, CHANGE -> 2; case TASK, BUG -> 1;
    }; }
    private Ticket.WorkItemKind defaultKind(Ticket.TicketType type){return type==Ticket.TicketType.bug?Ticket.WorkItemKind.BUG:type==Ticket.TicketType.support?Ticket.WorkItemKind.REQUEST:Ticket.WorkItemKind.STORY;}
}
