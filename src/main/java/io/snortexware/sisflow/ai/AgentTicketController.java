package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.dto.CreateTicketRequest;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.entities.Ticket;
import io.snortexware.sisflow.repositories.ProjectRepository;
import io.snortexware.sisflow.security.AgentTokenAuthFilter;
import io.snortexware.sisflow.services.TicketService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Work items created by the runner / MCP (agent tokens only): the same rules as the app (TicketService), in a
 * project of the token's tenant and, for a token bound to a customer, only in that customer's projects.
 */
@RestController
@RequestMapping("/agent/v1/tickets")
public class AgentTicketController {
    private final TicketService tickets;
    private final ProjectRepository projects;

    public AgentTicketController(TicketService tickets, ProjectRepository projects) {
        this.tickets = tickets;
        this.projects = projects;
    }

    public record CreateRequest(
            @NotNull UUID projectId,
            @NotBlank @Size(max = 240) String title,
            @Size(max = 100_000) String description,
            @Size(max = 100_000) String acceptanceCriteria,
            Ticket.TicketType type,
            Ticket.Priority priority,
            Ticket.WorkItemKind workItemKind,
            UUID parentId) {}

    public record Created(UUID id, Long code, String title, UUID projectId, String projectName) {}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Created create(HttpServletRequest request, @Valid @RequestBody CreateRequest body) {
        if (!(request.getAttribute(AgentTokenAuthFilter.TOKEN_ATTRIBUTE) instanceof AgentToken token)) throw AiException.forbidden();
        Project project = projects.findByIdAndTenantId(body.projectId(), token.getTenantId())
                .orElseThrow(() -> AiException.notFound("PROJECT"));
        Customer customer = RepositoryService.customerOf(project);
        // A customer-bound token must not learn that another customer's project exists: same 404.
        if (token.getCustomerId() != null && (customer == null || !token.getCustomerId().equals(customer.getId())))
            throw AiException.notFound("PROJECT");

        CreateTicketRequest req = new CreateTicketRequest();
        req.setProjectId(project.getId());
        req.setCustomerId(customer == null ? null : customer.getId());
        req.setTitle(body.title().trim());
        req.setDescription(body.description());
        req.setAcceptanceCriteria(body.acceptanceCriteria());
        req.setType(body.type() == null ? Ticket.TicketType.improvement : body.type());
        req.setPriority(body.priority() == null ? Ticket.Priority.medium : body.priority());
        req.setWorkItemKind(body.workItemKind());
        req.setParentId(body.parentId());
        Ticket t = tickets.createTicket(req, token.getUserId());
        return new Created(t.getId(), t.getCode(), t.getTitle(), project.getId(), project.getName());
    }
}
