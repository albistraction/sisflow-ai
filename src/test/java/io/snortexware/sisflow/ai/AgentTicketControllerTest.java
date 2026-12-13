package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.dto.CreateTicketRequest;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.repositories.ProjectRepository;
import io.snortexware.sisflow.security.AgentTokenAuthFilter;
import io.snortexware.sisflow.services.TicketService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AgentTicketControllerTest {
    private final TicketService tickets = mock(TicketService.class);
    private final ProjectRepository projects = mock(ProjectRepository.class);
    private final AgentTicketController controller = new AgentTicketController(tickets, projects);
    private final UUID tenant = UUID.randomUUID(), user = UUID.randomUUID();
    private final Customer acme = Customer.builder().id(UUID.randomUUID()).build();
    private final Project project = Project.builder().id(UUID.randomUUID()).name("Dispeak")
            .system(io.snortexware.sisflow.entities.System.builder().customer(acme).build()).build();

    private MockHttpServletRequest request(UUID customerId) {
        AgentToken token = mock(AgentToken.class);
        when(token.getTenantId()).thenReturn(tenant);
        when(token.getUserId()).thenReturn(user);
        when(token.getCustomerId()).thenReturn(customerId);
        MockHttpServletRequest r = new MockHttpServletRequest();
        r.setAttribute(AgentTokenAuthFilter.TOKEN_ATTRIBUTE, token);
        return r;
    }

    private AgentTicketController.CreateRequest body() {
        return new AgentTicketController.CreateRequest(project.getId(), " Documentar ", "d", null, null, null, null, null);
    }

    @Test void createsInTheProjectWithItsCustomerAndTheTokensUser() {
        when(projects.findByIdAndTenantId(project.getId(), tenant)).thenReturn(Optional.of(project));
        when(tickets.createTicket(any(), eq(user))).thenReturn(Ticket.builder().id(UUID.randomUUID()).code(42L).title("Documentar").build());
        var created = controller.create(request(null), body());
        assertEquals(42L, created.code());
        ArgumentCaptor<CreateTicketRequest> req = ArgumentCaptor.forClass(CreateTicketRequest.class);
        verify(tickets).createTicket(req.capture(), eq(user));
        assertEquals(acme.getId(), req.getValue().getCustomerId());
        assertEquals("Documentar", req.getValue().getTitle());
        assertEquals(Ticket.TicketType.improvement, req.getValue().getType());
    }

    /** Regression: a customer-bound token cannot create work items in another customer's project, nor another tenant's. */
    @Test void customerBoundTokensAndOtherTenantsGet404() {
        when(projects.findByIdAndTenantId(project.getId(), tenant)).thenReturn(Optional.of(project));
        AiException e = assertThrows(AiException.class, () -> controller.create(request(UUID.randomUUID()), body()));
        assertEquals(404, e.getStatus().value());
        when(projects.findByIdAndTenantId(project.getId(), tenant)).thenReturn(Optional.empty());
        assertEquals(404, assertThrows(AiException.class, () -> controller.create(request(null), body())).getStatus().value());
        verify(tickets, never()).createTicket(any(), any());
    }

    @Test void requestsWithoutAnAgentTokenAreRefused() {
        assertEquals(403, assertThrows(AiException.class, () -> controller.create(new MockHttpServletRequest(), body())).getStatus().value());
    }
}
