package io.snortexware.sisflow.services;

import io.snortexware.sisflow.ai.AdoItemService;
import io.snortexware.sisflow.dto.CreateInteractionRequest;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.entities.UserProfile;
import io.snortexware.sisflow.repositories.TicketInteractionRepository;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.security.TenantContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Comments on a card mirrored from Azure DevOps go to the work item; internal notes never leave SisFlow. */
class TicketInteractionServiceAdoTest {
    private final TicketInteractionRepository interactions = mock(TicketInteractionRepository.class);
    private final TicketRepository tickets = mock(TicketRepository.class);
    private final UserProfileRepository users = mock(UserProfileRepository.class);
    private final TenantContext tenant = mock(TenantContext.class);
    private final AdoItemService ado = mock(AdoItemService.class);
    private final TicketInteractionService service = new TicketInteractionService(interactions, tickets, users,
            mock(AuthorizationService.class), tenant, mock(NotificationService.class), ado);

    private final UUID tenantId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();
    private final UUID ticketId = UUID.randomUUID();
    private Ticket ticket;

    @BeforeEach void setUp() {
        ticket = Ticket.builder().id(ticketId).externalSource("ADO").externalId("67543").externalConnectionId(UUID.randomUUID()).build();
        UserProfile user = mock(UserProfile.class);
        when(user.getName()).thenReturn("Ana");
        when(user.getRole()).thenReturn(UserProfile.Role.admin);
        when(tenant.getCurrentTenant()).thenReturn(tenantId);
        when(tickets.findByIdAndTenantId(ticketId, tenantId)).thenReturn(Optional.of(ticket));
        when(users.findByIdAndTenant_Id(userId, tenantId)).thenReturn(Optional.of(user));
        when(interactions.save(any())).thenAnswer(i -> i.getArgument(0));
    }

    private static CreateInteractionRequest request(String message, boolean internal) {
        CreateInteractionRequest r = new CreateInteractionRequest();
        r.setMessage(message);
        r.setInternal(internal);
        return r;
    }

    @Test void aCommentOnAnAzureCardGoesToTheWorkItem() {
        service.post(ticketId, userId, request("Pode seguir", false));
        verify(ado).mirrorComment(tenantId, ticket, "Ana", "Pode seguir");
        verify(interactions).save(any());
    }

    @Test void anInternalNoteStaysInSisFlow() {
        service.post(ticketId, userId, request("só para o time", true));
        verify(ado, never()).mirrorComment(any(), any(), any(), any());
        verify(interactions).save(any());
    }

    @Test void aCardThatIsNotFromAzureIsNotMirrored() {
        ticket.setExternalSource(null);
        service.post(ticketId, userId, request("oi", false));
        verify(ado, never()).mirrorComment(any(), any(), any(), any());
    }

    @Test void whenAzureRefusesNothingIsSaved() {
        doThrow(new RuntimeException("401")).when(ado).mirrorComment(any(), any(), any(), any());
        assertThrows(ResponseStatusException.class, () -> service.post(ticketId, userId, request("oi", false)));
        verify(interactions, never()).save(any());
    }
}
