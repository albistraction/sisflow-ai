package io.snortexware.sisflow.kb;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.snortexware.sisflow.ai.AiException;
import io.snortexware.sisflow.ai.RepositoryService;
import io.snortexware.sisflow.entities.Customer;
import io.snortexware.sisflow.entities.Project;
import io.snortexware.sisflow.repositories.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** KbService against in-memory repositories: tenant/customer scoping, conflicts, Git sync and the public pages. */
class KbServiceTest {
    private final KbSpaceRepository spaces = mock(KbSpaceRepository.class);
    private final KbDocumentRepository documents = mock(KbDocumentRepository.class);
    private final KbDocumentVersionRepository versions = mock(KbDocumentVersionRepository.class);
    private final KbSchemaRepository schemas = mock(KbSchemaRepository.class);
    private final ProjectRepository projects = mock(ProjectRepository.class);
    private final RepositoryService repositories = mock(RepositoryService.class);
    private final KbService service = new KbService(spaces, documents, versions, schemas, projects, repositories, new ObjectMapper());

    private final UUID tenant = UUID.randomUUID();
    private final UUID user = UUID.randomUUID();
    private final Customer acme = Customer.builder().id(UUID.randomUUID()).build();
    private final Project project = Project.builder().id(UUID.randomUUID()).name("ERP").projectKey("ERP").status(Project.Status.active)
            .system(io.snortexware.sisflow.entities.System.builder().customer(acme).build()).build();
    private final KbService.Caller app = new KbService.Caller(tenant, user, null);
    private final List<KbSpace> spaceRows = new ArrayList<>();
    private final List<KbDocument> docRows = new ArrayList<>();

    @BeforeEach void store() {
        when(projects.findByIdAndTenantId(any(), any())).thenAnswer(i -> i.getArgument(0).equals(project.getId()) && i.getArgument(1).equals(tenant)
                ? Optional.of(project) : Optional.empty());
        when(projects.findByTenantId(tenant)).thenReturn(List.of(project));
        when(spaces.save(any())).thenAnswer(i -> { KbSpace s = i.getArgument(0); if (s.getId() == null) { s.setId(UUID.randomUUID()); spaceRows.add(s); } return s; });
        when(spaces.findByTenantIdAndProjectId(any(), any())).thenAnswer(i -> spaceRows.stream()
                .filter(s -> s.getTenantId().equals(i.getArgument(0)) && s.getProjectId().equals(i.getArgument(1))).findFirst());
        when(spaces.findByTenantId(tenant)).thenAnswer(i -> spaceRows);
        when(spaces.findByPublicSlug(anyString())).thenAnswer(i -> spaceRows.stream().filter(s -> i.getArgument(0).equals(s.getPublicSlug())).findFirst());
        when(documents.save(any())).thenAnswer(i -> { KbDocument d = i.getArgument(0); if (d.getId() == null) { d.setId(UUID.randomUUID()); docRows.add(d); } return d; });
        when(documents.findByTenantIdAndSpaceIdAndPath(any(), any(), anyString())).thenAnswer(i -> docRows.stream()
                .filter(d -> d.getTenantId().equals(i.getArgument(0)) && d.getSpaceId().equals(i.getArgument(1)) && d.getPath().equals(i.getArgument(2))).findFirst());
        when(documents.findByTenantIdAndSpaceIdAndDeletedFalseOrderByPathAsc(any(), any())).thenAnswer(i -> docRows.stream()
                .filter(d -> d.getSpaceId().equals(i.getArgument(1)) && !d.isDeleted()).toList());
    }

    private static final String PUBLIC_DOC = "---\nvisibility: public\n---\n# Faturamento\n\n## Em uma frase\n\nFatura pedidos.\n\n## Efeitos colaterais\n\nGrava TB_NOTA.\n";

    private int status(Runnable r) {
        AiException e = assertThrows(AiException.class, r::run);
        return e.getStatus().value();
    }

    /** Regression: a runner token bound to another customer cannot see or write this customer's project. */
    @Test void customerBoundTokensOnlyReachTheirCustomersProjects() {
        KbService.Caller other = new KbService.Caller(tenant, user, UUID.randomUUID());
        assertEquals(404, status(() -> service.save(other, project.getId(), "a.md", "# A", null, "ai")));
        assertEquals(404, status(() -> service.listDocuments(other, project.getId())));
        assertTrue(service.listSpaces(other).isEmpty());
        KbService.Caller same = new KbService.Caller(tenant, user, acme.getId());
        assertEquals("a.md", service.save(same, project.getId(), "a.md", "# A", null, "ai").path());
        // and another tenant never finds the project at all
        assertEquals(404, status(() -> service.getSpace(new KbService.Caller(UUID.randomUUID(), user, null), project.getId())));
    }

    @Test void savingOverSomeoneElsesVersionIsAConflict() {
        var v1 = service.save(app, project.getId(), "flows/a.md", "# A\n\nprimeira", null, "manual");
        assertEquals(1, v1.version());
        assertTrue(v1.pendingExport());
        var v2 = service.save(app, project.getId(), "flows/a.md", "# A\n\nsegunda", 1, "manual");
        assertEquals(2, v2.version());
        assertEquals(409, status(() -> service.save(app, project.getId(), "flows/a.md", "# A\n\nterceira", 1, "manual")));
        assertEquals(409, status(() -> service.save(app, project.getId(), "flows/a.md", "# A\n\nnovo", null, "manual")));
        assertEquals(400, status(() -> service.save(app, project.getId(), "../fora.md", "# x", null, "manual")));
        verify(versions, times(1)).save(any());
    }

    /** Git never overwrites an app edit that was not exported yet: it is reported as a conflict instead. */
    @Test void syncMirrorsGitButKeepsUnexportedAppEdits() {
        var first = service.syncPush(app, project.getId(), new KbDtos.SyncPushRequest("abc123",
                List.of(new KbDtos.SyncFile("README.md", "# Visão"), new KbDtos.SyncFile("flows/a.md", "# A")), true));
        assertEquals(2, first.created());
        service.save(app, project.getId(), "flows/a.md", "# A\n\neditado no app", 1, "manual");
        var second = service.syncPush(app, project.getId(), new KbDtos.SyncPushRequest("def456",
                List.of(new KbDtos.SyncFile("README.md", "# Visão 2"), new KbDtos.SyncFile("flows/a.md", "# A\n\nmudou no git")), true));
        assertEquals(1, second.updated());
        assertEquals(List.of("flows/a.md"), second.conflicts());
        KbDocument a = docRows.stream().filter(d -> d.getPath().equals("flows/a.md")).findFirst().orElseThrow();
        assertTrue(a.getContent().contains("editado no app"));
        // the same content arriving from Git (the export was merged) clears the pending flag
        var third = service.syncPush(app, project.getId(), new KbDtos.SyncPushRequest("fed789",
                List.of(new KbDtos.SyncFile("README.md", "# Visão 2"), new KbDtos.SyncFile("flows/a.md", "# A\n\neditado no app")), true));
        assertEquals(1, third.updated());
        assertFalse(a.isPendingExport());
        // a file removed from Git is removed here (full sync)
        var fourth = service.syncPush(app, project.getId(), new KbDtos.SyncPushRequest(null, List.of(new KbDtos.SyncFile("README.md", "# Visão 2")), true));
        assertEquals(1, fourth.deleted());
        assertTrue(a.isDeleted());
    }

    /** Regression: public pages show only published spaces and documents marked public, in their public view. */
    @Test void publicPagesShowOnlyWhatWasPublished() {
        service.save(app, project.getId(), "modules/fat.md", PUBLIC_DOC, null, "manual");
        service.save(app, project.getId(), "interno.md", "# Interno\n\nsegredo de negócio", null, "manual");
        service.save(app, project.getId(), "database/principal/fat/TB_NOTA.md", "---\nvisibility: public\n---\n# TB_NOTA", null, "schema");
        assertEquals(404, status(() -> service.publicSpaceView("erp-docs"))); // no slug yet
        service.updateSettings(app, project.getId(), new KbDtos.SettingsRequest(null, "erp-docs", null, null, null, "ERP", null, null));
        assertEquals(404, status(() -> service.publicSpaceView("erp-docs"))); // slug but not enabled
        service.updateSettings(app, project.getId(), new KbDtos.SettingsRequest(true, null, true, false, null, null, null, null));
        var space = service.publicSpaceView("erp-docs");
        assertEquals(List.of("modules/fat.md"), space.documents().stream().map(KbDtos.PublicNavItem::path).toList());
        assertEquals(404, status(() -> service.publicDocument("erp-docs", "interno.md")));
        assertEquals(404, status(() -> service.publicDocument("erp-docs", "database/principal/fat/TB_NOTA.md"))); // schema not published
        assertEquals(404, status(() -> service.publicDocument("erp-docs", "../interno.md")));
        String body = service.publicDocument("erp-docs", "modules/fat.md").body();
        assertTrue(body.contains("Fatura pedidos."));
        assertFalse(body.contains("Efeitos colaterais")); // business-only
        assertFalse(body.contains("visibility"));
    }

    @Test void enablingPublicPagesNeedsASlugAndSlugsAreUnique() {
        assertEquals(400, status(() -> service.updateSettings(app, project.getId(), new KbDtos.SettingsRequest(true, null, null, null, null, null, null, null))));
        spaceRows.add(KbSpace.builder().id(UUID.randomUUID()).tenantId(UUID.randomUUID()).projectId(UUID.randomUUID()).publicSlug("taken").build());
        assertEquals(409, status(() -> service.updateSettings(app, project.getId(), new KbDtos.SettingsRequest(null, "taken", null, null, null, null, null, null))));
    }

    @Test void schemaUploadGeneratesDocumentsAndKeepsHumanText() throws Exception {
        when(schemas.findFirstByTenantIdAndSpaceIdAndDatabaseNameOrderByVersionDesc(any(), any(), anyString())).thenReturn(Optional.empty());
        var schema = new ObjectMapper().readTree(java.nio.file.Files.readString(java.nio.file.Path.of("agent/test/fixtures/kb/dicdados/esperado/schema.json")));
        var result = service.uploadSchema(app, project.getId(), schema).get(0);
        assertEquals("principal", result.databaseName());
        assertTrue(result.created() >= 8, String.valueOf(result.created()));
        KbDocument nota = docRows.stream().filter(d -> d.getPath().equals("database/principal/fat/TB_NOTA.md")).findFirst().orElseThrow();
        assertEquals("table", nota.getDocType());
        assertTrue(nota.isPendingExport());
        nota.setContent(nota.getContent().replace("_Fluxos que leem", "Emissão grava aqui.\n\n_Fluxos que leem"));
        var again = service.uploadSchema(app, project.getId(), schema).get(0);
        assertEquals(0, again.updated());
        assertTrue(nota.getContent().contains("Emissão grava aqui."));
        AiException invalid = assertThrows(AiException.class, () -> service.uploadSchema(app, project.getId(), new ObjectMapper().readTree("{\"specVersion\":\"x\"}")));
        assertEquals(HttpStatus.BAD_REQUEST, invalid.getStatus());
        assertFalse(invalid.getDetails().isEmpty());
    }

    /** Regression: a schema upload pending export must not make Git discard the text people wrote around the generated block. */
    @Test void gitKeepsPeoplesTextAroundAPendingGeneratedBlock() {
        String gen1 = "<!-- kb:gen:begin -->\n## Colunas\nv1\n<!-- kb:gen:end -->";
        String gen2 = "<!-- kb:gen:begin -->\n## Ligações\nv2\n<!-- kb:gen:end -->";
        service.save(app, project.getId(), "database/p/x/T.md", "# T\n\n_placeholder_\n\n" + gen1 + "\n", null, "schema");
        // the repository got the generated doc and a person filled the description
        String human = "# T\n\nUma linha por pedido.\n\n" + gen1 + "\n\n## Quem usa\n\n| Fluxo |\n";
        var r = service.syncPush(app, project.getId(), new KbDtos.SyncPushRequest("c1", List.of(new KbDtos.SyncFile("database/p/x/T.md", human)), false));
        assertEquals(List.of(), r.conflicts());
        KbDocument t = docRows.stream().filter(d -> d.getPath().equals("database/p/x/T.md")).findFirst().orElseThrow();
        assertEquals(human, t.getContent());
        assertFalse(t.isPendingExport());
        // a newer schema upload while Git still has the older block: people's text kept, newest block kept, still pending
        t.setContent(t.getContent().replace(gen1, gen2)); t.setSource("schema"); t.setPendingExport(true);
        r = service.syncPush(app, project.getId(), new KbDtos.SyncPushRequest("c2", List.of(new KbDtos.SyncFile("database/p/x/T.md", human.replace("pedido", "pedido de venda"))), false));
        assertEquals(List.of(), r.conflicts());
        assertTrue(t.getContent().contains("Uma linha por pedido de venda.") && t.getContent().contains("v2") && !t.getContent().contains("v1"), t.getContent());
        assertTrue(t.isPendingExport());
        // a person's edit in the app is still protected
        service.save(app, project.getId(), "manual.md", "# M\n\napp", null, "manual");
        r = service.syncPush(app, project.getId(), new KbDtos.SyncPushRequest("c3", List.of(new KbDtos.SyncFile("manual.md", "# M\n\ngit")), false));
        assertEquals(List.of("manual.md"), r.conflicts());
    }

    /** "Publish everything": all documents except visibility: private, internal "_" files and (unless enabled) the database map. */
    @Test void publishingEverythingKeepsPrivateInternalAndDatabaseDocsOut() {
        service.save(app, project.getId(), "README.md", "# Visão\n\nO produto.", null, "manual");
        service.save(app, project.getId(), "flows/a.md", "# A\n\nFluxo.", null, "manual");
        service.save(app, project.getId(), "flows/b.md", "---\nvisibility: private\n---\n# B\n\nSegredo.", null, "manual");
        service.save(app, project.getId(), "_inventario.md", "# Inventário", null, "manual");
        service.save(app, project.getId(), "database/p/x/T.md", "# T", null, "schema");
        service.updateSettings(app, project.getId(), new KbDtos.SettingsRequest(true, "erp", false, false, null, null, null, null));
        assertTrue(service.publicSpaceView("erp").documents().isEmpty()); // only visibility: public by default
        service.updateSettings(app, project.getId(), new KbDtos.SettingsRequest(null, null, null, null, true, null, null, null));
        assertEquals(List.of("README.md", "flows/a.md"), service.publicSpaceView("erp").documents().stream().map(KbDtos.PublicNavItem::path).toList());
        assertEquals(404, status(() -> service.publicDocument("erp", "flows/b.md")));
        assertEquals(404, status(() -> service.publicDocument("erp", "_inventario.md")));
        assertEquals(404, status(() -> service.publicDocument("erp", "database/p/x/T.md")));
        assertTrue(service.publicDocument("erp", "flows/a.md").body().contains("Fluxo."));
    }
}
