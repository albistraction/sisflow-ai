package io.snortexware.sisflow.ai;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ItemKeyTest {
    @Test void withoutAPatternAzureCardsUseTheWorkItemIdAndOthersTheSisFlowCode() {
        assertEquals("AB#67543", WorkflowDefinition.itemKey(null, 67543L, 1754L, "SDE"));
        assertEquals("AB#67543", WorkflowDefinition.itemKey("  ", 67543L, null, null));
        assertEquals("SF-1754", WorkflowDefinition.itemKey(null, null, 1754L, "SDE"));
    }

    @Test void aPatternNamesTheCard() {
        assertEquals("AB#67543", WorkflowDefinition.itemKey("AB#{id}", 67543L, 1754L, "SDE"));
        assertEquals("SDE-1754", WorkflowDefinition.itemKey("{project}-{code}", 67543L, 1754L, "SDE"));
        assertEquals("1754", WorkflowDefinition.itemKey("{project}-{code}", null, 1754L, null), "no dangling separator without a project");
        assertEquals("ERP 42", WorkflowDefinition.itemKey("ERP {id}", null, 42L, null), "{id} falls back to the SisFlow code");
        assertEquals("WI67543", WorkflowDefinition.itemKey("WI{code}", 67543L, null, null), "{code} falls back to the Azure id");
    }

    @Test void onlySafePatternsThatIdentifyTheCardAreAccepted() {
        for (String ok : new String[]{"AB#{id}", "{project}-{code}", "SF-{code}", "Card {id}.x"})
            assertTrue(WorkflowDefinition.KEY_PATTERN.matcher(ok).matches(), ok);
        for (String bad : new String[]{"AB#", "{project}", "{id}/../x", "{id};rm", "{other}{id}", "$(x){id}", "a".repeat(41) + "{id}"})
            assertFalse(WorkflowDefinition.KEY_PATTERN.matcher(bad).matches(), bad);
    }
}
