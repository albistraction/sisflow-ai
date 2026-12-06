package io.snortexware.sisflow.services;

import io.snortexware.sisflow.dto.LogTimeRequest;
import io.snortexware.sisflow.entities.*;
import io.snortexware.sisflow.repositories.*;
import io.snortexware.sisflow.security.TenantContext;
import io.snortexware.sisflow.security.exceptions.AppException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;

@Service @RequiredArgsConstructor
public class TimeEntryService {
    private final TimeEntryRepository entries;
    private final TicketRepository tickets;
    private final UserProfileRepository users;
    private final AuditService audit;
    private final AuthorizationService authorization;
    private final TenantContext tenant;

    @Transactional
    public TimeEntry log(UUID ticketId, UUID callerId, LogTimeRequest request) {
        UUID tenantId = tenant.getCurrentTenant();
        Ticket ticket = tickets.findByIdAndTenantId(ticketId, tenantId).orElseThrow(AppException::notFound);
        authorization.validateCanViewTicket(callerId, ticket);
        UserProfile user = users.findByIdAndTenant_Id(callerId, tenantId).orElseThrow(AppException::unauthorized);
        TimeEntry saved = entries.save(TimeEntry.builder().ticket(ticket).user(user).hours(request.getHours())
                .description(request.getDescription()).workDate(request.getWorkDate() == null ? LocalDate.now() : request.getWorkDate())
                .createdAt(OffsetDateTime.now()).build());
        audit.record(ticketId, callerId, AuditService.TIME_LOGGED, null, request.getHours().toString());
        return saved;
    }

    public List<TimeEntry> week(UUID requestedUserId, LocalDate monday) {
        UUID caller = tenant.getCurrentUser();
        UUID userId = requestedUserId == null ? caller : requestedUserId;
        if (!userId.equals(caller) && !authorization.isModeratorOrAbove(caller)) throw AppException.forbidden();
        users.findByIdAndTenant_Id(userId, tenant.getCurrentTenant()).orElseThrow(AppException::notFound);
        return entries.findWeek(userId, tenant.getCurrentTenant(), monday, monday.plusDays(6));
    }

    @Transactional
    public TimeEntry update(UUID id, LogTimeRequest request) {
        TimeEntry entry = entries.findOwned(id, tenant.getCurrentUser(), tenant.getCurrentTenant()).orElseThrow(AppException::notFound);
        entry.setHours(request.getHours()); entry.setDescription(request.getDescription());
        if (request.getWorkDate() != null) entry.setWorkDate(request.getWorkDate());
        return entries.save(entry);
    }

    @Transactional public void deleteOwn(UUID id) {
        entries.delete(entries.findOwned(id, tenant.getCurrentUser(), tenant.getCurrentTenant()).orElseThrow(AppException::notFound));
    }

    public List<TimeEntry> listForCaller(UUID ticketId, UUID callerId) {
        Ticket ticket = tickets.findByIdAndTenantId(ticketId, tenant.getCurrentTenant()).orElseThrow(AppException::notFound);
        authorization.validateCanViewTicket(callerId, ticket);
        return entries.findByTicketIdOrderByCreatedAtAsc(ticketId);
    }

    @Transactional public TimeEntry logForCaller(UUID ticketId, UUID callerId, LogTimeRequest request) {
        Ticket ticket = tickets.findByIdAndTenantId(ticketId, tenant.getCurrentTenant()).orElseThrow(AppException::notFound);
        authorization.validateCanViewTicket(callerId, ticket); return log(ticketId, callerId, request);
    }

    @Transactional public void deleteForCaller(UUID ticketId, UUID entryId, UUID callerId) {
        Ticket ticket = tickets.findByIdAndTenantId(ticketId, tenant.getCurrentTenant()).orElseThrow(AppException::notFound);
        authorization.validateCanViewTicket(callerId, ticket);
        TimeEntry entry = entries.findOwned(entryId, callerId, tenant.getCurrentTenant()).orElseThrow(AppException::notFound);
        if (!entry.getTicket().getId().equals(ticketId)) throw AppException.notFound(); entries.delete(entry);
    }
}
