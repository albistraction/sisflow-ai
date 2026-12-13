package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.entities.ScmIntegration;
import io.snortexware.sisflow.repositories.ProjectRepository;
import io.snortexware.sisflow.repositories.TicketInteractionRepository;
import io.snortexware.sisflow.repositories.TicketRepository;
import io.snortexware.sisflow.repositories.TicketStatusConfigRepository;
import io.snortexware.sisflow.repositories.UserProfileRepository;
import io.snortexware.sisflow.services.AuthorizationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Runs without a card: started on a project (e.g. the documentation pipeline). */
class ProjectRunTest {
    private final AgentRunRepository runs = mock(AgentRunRepository.class);
    private final AgentWorkflowService workflows = mock(AgentWorkflowService.class);
    private final AuthorizationService authorization = mock(AuthorizationService.class);
    private final RepositoryService repositories = mock(RepositoryService.class);
    private final ProjectRepository projects = mock(ProjectRepository.class);
    private final TaskContextService context = mock(TaskContextService.class);
    private final RunnerDispatchService dispatch = new RunnerDispatchService(mock(AgentRunnerRepository.class), mock(AgentTokenRepository.class),
            mock(RunnerPreferenceRepository.class), runs, mock(RunnerProjectDefaultRepository.class));
    private final AgentRunService service = new AgentRunService(runs, mock(AgentRunEventRepository.class), workflows,
            mock(AdoConnectionService.class), mock(AdoClient.class), mock(TicketRepository.class), mock(TicketStatusConfigRepository.class),
            mock(TicketInteractionRepository.class), mock(UserProfileRepository.class), authorization, new ObjectMapper(), repositories,
            mock(GitAccountService.class), mock(GitHubClient.class), projects, mock(RunNotifier.class), context,
            mock(RunnerGitAccountService.class), mock(AgentRunnerRepository.class), dispatch, "http://app", 10);
    private final UUID tenant = UUID.randomUUID(), user = UUID.randomUUID();
    private final Customer acme = Customer.builder().id(UUID.randomUUID()).build();
    private final Project project = Project.builder().id(UUID.randomUUID()).name("Dispeak").projectKey("DSP")
            .system(io.snortexware.sisflow.entities.System.builder().customer(acme).build()).build();
    private final AgentWorkflow workflow = AgentWorkflow.builder().id(UUID.randomUUID()).name("Documentar o projeto").branchPattern("docs/{key}").build();

    @BeforeEach void setUp() {
        when(authorization.isDeveloperOrAbove(user)).thenReturn(true);
        when(workflows.resolveForRun(any(), any(), any())).thenReturn(workflow);
        when(workflows.snapshot(workflow)).thenReturn("{}");
        when(projects.findByIdAndTenantId(project.getId(), tenant)).thenReturn(Optional.of(project));
        when(repositories.defaultFor(tenant, project.getId())).thenReturn(Optional.of(ScmIntegration.builder().id(UUID.randomUUID())
                .project(project).slug("acme/dispeak").defaultBranch("main").build()));
        when(context.forProject(any(), any(), any())).thenReturn("ctx");
        when(runs.findByTenantIdAndStartedByAndStatusInOrderByCreatedAtDesc(any(), any(), any())).thenReturn(List.of());
        when(runs.save(any())).thenAnswer(i -> i.getArgument(0));
    }

    private AiDtos.StartRunRequest req(String title) {
        return new AiDtos.StartRunRequest(workflow.getId(), null, null, null, null, null, null, null, null, project.getId(), title, null, null, null);
    }

    @Test void startsOnTheProjectWithItsDefaultRepositoryAndNoCard() {
        AgentRun run = service.start(tenant, user, req(null), null);
        assertEquals(AgentRun.Source.PROJECT, run.getSource());
        assertNull(run.getTicketId());
        assertTrue(run.getItemKey().startsWith("DSP-"), run.getItemKey());
        assertEquals("Documentar o projeto — Dispeak", run.getTitle());
        assertEquals("acme/dispeak", run.getRepository());
        assertEquals("main", run.getBaseBranch());
        assertEquals(acme.getId(), run.getCustomerId());
        assertEquals("Doc inicial", service.start(tenant, user, req(" Doc inicial "), null).getTitle());
    }

    /** Regression: a token bound to another customer cannot start runs on this project. */
    @Test void otherCustomersAndTenantsGet404() {
        AiException e = assertThrows(AiException.class, () -> service.start(tenant, user, req(null), UUID.randomUUID()));
        assertEquals(404, e.getStatus().value());
        assertEquals(404, assertThrows(AiException.class, () -> service.start(UUID.randomUUID(), user,
                new AiDtos.StartRunRequest(null, null, null, null, null, null, null, null, null, project.getId(), null, null, null, null), null)).getStatus().value());
        verify(runs, never()).save(any());
    }

    @Test void oneActiveRunPerProjectAndWorkflow() {
        AgentRun active = AgentRun.builder().source(AgentRun.Source.PROJECT).workflowId(workflow.getId()).itemKey("DSP-20261213-1900").build();
        when(runs.findByTenantIdAndStartedByAndStatusInOrderByCreatedAtDesc(any(), any(), any())).thenReturn(List.of(active));
        assertEquals(409, assertThrows(AiException.class, () -> service.start(tenant, user, req(null), null)).getStatus().value());
    }
}
