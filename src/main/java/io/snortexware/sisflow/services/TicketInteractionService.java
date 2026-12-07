package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.CreateInteractionRequest;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.entities.TicketInteraction;
import io.snortexware.sisflow.entities.UserProfile;
import io.snortexware.sisflow.repositories.TicketInteractionRepository;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.security.exceptions.AppException;
import io.snortexware.sisflow.security.TenantContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class TicketInteractionService {

    private final TicketInteractionRepository ticketInteractionRepository;
    private final TicketRepository ticketRepository;
    private final UserProfileRepository userProfileRepository;
    private final AuthorizationService authorizationService;
    private final TenantContext tenantContext;
    private final NotificationService notificationService;
    private final io.snortexware.sisflow.ai.AdoItemService adoItems;

    @Transactional
    public TicketInteraction post(UUID ticketId, UUID callerId, CreateInteractionRequest request) {
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId,tenantContext.getCurrentTenant())
                .orElseThrow(AppException::notFound);

        UserProfile user = userProfileRepository.findByIdAndTenant_Id(callerId,tenantContext.getCurrentTenant())
                .orElseThrow(AppException::unauthorized);
        boolean customer=user.getRole()==UserProfile.Role.client;
        if(customer&&request.isInternal())throw AppException.forbidden();

        TicketInteraction interaction = TicketInteraction.builder()
                .ticket(ticket)
                .user(user)
                .message(request.getMessage())
                .isInternal(request.isInternal())
                .channel(TicketInteraction.Channel.PORTAL)
                .authorType(customer?TicketInteraction.AuthorType.CUSTOMER:TicketInteraction.AuthorType.AGENT)
                .createdAt(OffsetDateTime.now())
                .build();

        // A card mirrored from Azure DevOps: the comment goes to the work item too. Internal notes stay in SisFlow.
        // If Azure refuses, nothing is saved, so the two never disagree in silence.
        if (!request.isInternal() && io.snortexware.sisflow.ai.AdoItemService.isLinked(ticket)) {
            try {
                adoItems.mirrorComment(tenantContext.getCurrentTenant(), ticket, user.getName(), request.getMessage());
            } catch (RuntimeException e) {
                log.warn("Azure DevOps refused the comment on work item {}: {}", ticket.getExternalId(), e.getMessage());
                throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_GATEWAY,
                        "O Azure DevOps não aceitou o comentário; ele não foi salvo.");
            }
        }
        TicketInteraction saved=ticketInteractionRepository.save(interaction);
        if(!customer&&!request.isInternal()&&ticket.getFirstResponseAt()==null){ticket.setFirstResponseAt(OffsetDateTime.now());ticketRepository.save(ticket);}
        if(customer){ticket.setWaitingCustomerAt(null);ticketRepository.save(ticket);if(ticket.getAssignedTo()!=null)notificationService.notifyUser(ticket.getAssignedTo(),user,ticket,io.snortexware.sisflow.entities.Notification.Type.COMMENTED,"Cliente respondeu em SF-"+ticket.getCode(),ticket.getTitle());}
        else if(!request.isInternal()){ticket.setWaitingCustomerAt(OffsetDateTime.now());ticketRepository.save(ticket);notificationService.notifyUser(ticket.getCreatedBy(),user,ticket,io.snortexware.sisflow.entities.Notification.Type.COMMENTED,"Nova resposta em SF-"+ticket.getCode(),ticket.getTitle());}
        return saved;
    }

    public List<TicketInteraction> list(UUID ticketId, String callerRole) {
        if (!ticketRepository.existsById(ticketId))
            throw AppException.notFound();

        if ("client".equals(callerRole)) {
            return ticketInteractionRepository.findByTicketIdAndIsInternal(ticketId, false);
        }

        return ticketInteractionRepository.findByTicketIdOrderByCreatedAtAsc(ticketId);
    }

    public List<TicketInteraction> listForCaller(UUID ticketId, UUID callerId) {
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId,tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        authorizationService.validateCanViewTicket(callerId, ticket);

        UserProfile caller = userProfileRepository.findByIdAndTenant_Id(callerId,tenantContext.getCurrentTenant()).orElseThrow(AppException::unauthorized);
        return list(ticketId, caller.getRole().name());
    }

    @Transactional
    public TicketInteraction postForCaller(UUID ticketId, UUID callerId, CreateInteractionRequest request) {
        Ticket ticket = ticketRepository.findByIdAndTenantId(ticketId,tenantContext.getCurrentTenant()).orElseThrow(AppException::notFound);
        authorizationService.validateCanViewTicket(callerId, ticket);
        return post(ticketId, callerId, request);
    }
}
