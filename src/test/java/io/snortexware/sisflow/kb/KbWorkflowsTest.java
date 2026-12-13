package io.snortexware.sisflow.kb;

import io.snortexware.sisflow.ai.WorkflowDefinition;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class KbWorkflowsTest {
    /** The only-SisFlow documentation never touches Git: no commit, push or PR, and it ends by publishing to SisFlow. */
    @Test void appOnlyBootstrapHasNoGitStepsAndPublishes() {
        WorkflowDefinition.Template t = KbWorkflows.templates().stream().filter(x -> x.name().equals(KbWorkflows.BOOTSTRAP_APP)).findFirst().orElseThrow();
        List<String> types = t.steps().stream().map(s -> s.type()).toList();
        assertTrue(types.stream().noneMatch(x -> x.startsWith("GIT_") || x.equals("OPEN_PR")), types.toString());
        var last = t.steps().get(t.steps().size() - 1);
        assertTrue(last.prompt().contains("sisflow_kb_publish"));
        assertTrue(t.steps().stream().filter(s -> "AGENT".equals(s.type())).allMatch(s -> s.prompt().contains("NÃO faça commit")));
        assertTrue(types.contains("APPROVAL"));
    }
}
