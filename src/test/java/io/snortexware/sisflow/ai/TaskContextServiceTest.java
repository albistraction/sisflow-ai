package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.repositories.TicketAttachmentRepository;
import io.snortexware.sisflow.repositories.TicketInteractionRepository;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.repositories.WorkItemRelationRepository;
import io.snortexware.sisflow.services.AuthorizationService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.*;

class TaskContextServiceTest {
    private final TicketRepository tickets = mock(TicketRepository.class);
    private final AdoConnectionService connections = mock(AdoConnectionService.class);
    private final AdoClient ado = mock(AdoClient.class);
    private final AuthorizationService authorization = mock(AuthorizationService.class);
    private final TaskContextService service = new TaskContextService(tickets, mock(TicketInteractionRepository.class),
            mock(TicketAttachmentRepository.class), mock(WorkItemRelationRepository.class), connections, ado, authorization, new ObjectMapper());

    private final UUID tenant = UUID.randomUUID();
    private final UUID owner = UUID.randomUUID();
    private final UUID connectionId = UUID.randomUUID();

    private Ticket azureCard() {
        return Ticket.builder().id(UUID.randomUUID()).code(1754L).title("Consulta de nota cancelada")
                .externalSource("ADO").externalId("67543").externalConnectionId(connectionId).externalType("Bug").externalState("Active")
                .externalUrl("https://dev.azure.com/acme/Proj/_workitems/edit/67543")
                .description("<div>Erro ao <b>consultar</b></div>")
                .externalFields("{\"System.AreaPath\":\"Proj\\\\Fiscal\",\"Custom.Fornecedor\":\"Campinas\",\"System.Rev\":9,\"Custom.Vazio\":\"\"}")
                .externalRelations("[{\"rel\":\"parent\",\"name\":\"Parent\",\"id\":67000,\"type\":\"Feature\",\"title\":\"Reforma\",\"state\":\"Active\",\"url\":\"https://dev.azure.com/acme/Proj/_workitems/edit/67000\"},"
                        + "{\"rel\":\"attachment\",\"name\":\"AttachedFile\",\"title\":\"NFSe_1.xml\",\"url\":\"https://dev.azure.com/acme/_apis/wit/attachments/1\"}]")
                .build();
    }

    @Test void anAzureCardSendsItsAzureIdFieldsRelationsAndDiscussion() {
        AdoConnection connection = mock(AdoConnection.class);
        when(connections.get(tenant, connectionId)).thenReturn(connection);
        when(ado.comments(eq(connection), eq(67543L), anyInt())).thenReturn(List.of(new AdoClient.Comment("Ana", "2026-12-01T10:00:00Z", "<p>Fornecedor é Campinas</p>")));
        String ctx = service.forTicket(tenant, azureCard(), "AB#67543");
        assertTrue(ctx.startsWith("# AB#67543 — Consulta de nota cancelada"), ctx);
        assertTrue(ctx.contains("ID do work item no Azure DevOps: 67543"));
        assertTrue(ctx.contains("Referência para commits e PRs: AB#67543"));
        assertTrue(ctx.contains("Link no Azure DevOps: https://dev.azure.com/acme/Proj/_workitems/edit/67543"));
        assertTrue(ctx.contains("Custom.Fornecedor: Campinas"));
        assertFalse(ctx.contains("System.Rev"), "noise fields are left out");
        assertFalse(ctx.contains("Custom.Vazio"));
        assertTrue(ctx.contains("Parent: AB#67000 [Feature] Reforma (Active)"));
        assertTrue(ctx.contains("AttachedFile: NFSe_1.xml"));
        assertTrue(ctx.contains("Fornecedor é Campinas"));
        assertTrue(ctx.contains("Erro ao consultar") && !ctx.contains("<div>"), "html becomes text");
        assertTrue(ctx.contains("sisflow_get_work_item"));
    }

    @Test void aSisFlowCardWithoutAzureDoesNotCallAzure() {
        Ticket t = Ticket.builder().id(UUID.randomUUID()).code(45L).title("Ajuste").description("texto").build();
        String ctx = service.forTicket(tenant, t, "SF-45");
        assertTrue(ctx.contains("Origem: SisFlow") && ctx.contains("Código: SF-45") && ctx.contains("texto"));
        verifyNoInteractions(ado, connections);
    }

    /** Regression: the agent only reads cards the person who started the run may see, and only inside the run's tenant. */
    @Test void aLookupIsLimitedToWhatTheRunOwnerMaySee() {
        Ticket other = Ticket.builder().id(UUID.randomUUID()).code(99L).title("Outro").build();
        AgentRun run = AgentRun.builder().id(UUID.randomUUID()).tenantId(tenant).startedBy(owner).itemKey("SF-45").title("T").build();
        when(tickets.findByCodeAndCustomer_Tenant_Id(99L, tenant)).thenReturn(Optional.of(other));
        doThrow(AiException.forbidden()).when(authorization).validateCanViewTicket(owner, other);
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(AiException.class, () -> service.lookup(run, "SF-99")).getStatus());

        when(tickets.findByCodeAndCustomer_Tenant_Id(7L, tenant)).thenReturn(Optional.empty());
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(AiException.class, () -> service.lookup(run, "7")).getStatus());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(AiException.class, () -> service.lookup(run, "../etc")).getStatus());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(AiException.class, () -> service.lookup(run, "AB#5")).getStatus(), "no Azure connection on this run");

        AgentRun orphan = AgentRun.builder().id(UUID.randomUUID()).tenantId(tenant).itemKey("SF-1").title("T").build();
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(AiException.class, () -> service.lookup(orphan, "SF-99")).getStatus());
        verify(ado, never()).getWorkItem(any(), anyLong());
    }

    @Test void anAzureReferenceFindsTheMirroredCardThroughTheRunsConnection() {
        Ticket card = azureCard();
        AdoConnection connection = mock(AdoConnection.class);
        when(connection.getId()).thenReturn(connectionId);
        when(connections.get(tenant, connectionId)).thenReturn(connection);
        when(tickets.findByExternalConnectionIdAndExternalId(connectionId, "67543")).thenReturn(Optional.of(card));
        AgentRun run = AgentRun.builder().id(UUID.randomUUID()).tenantId(tenant).startedBy(owner).adoConnectionId(connectionId).itemKey("AB#1").title("T").build();
        assertTrue(service.lookup(run, "ab#67543").startsWith("# AB#67543"));
        assertTrue(service.lookup(run, "67543").startsWith("# AB#67543"), "a bare number is an Azure id on an Azure run");
        verify(authorization, times(2)).validateCanViewTicket(owner, card);
    }
}
