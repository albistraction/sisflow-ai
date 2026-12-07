package io.snortexware.sisflow.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AdoBoardQueryTest {
    @Test
    void buildsTheBoardQueryFromItsDefinition() throws Exception {
        String def = """
                {"board":{"columns":[
                  {"name":"New","columnType":"incoming","stateMappings":{"User Story":"New","Bug":"New"}},
                  {"name":"Doing","columnType":"inProgress","stateMappings":{"User Story":"Active","Bug":"Active"}},
                  {"name":"Done","columnType":"outgoing","stateMappings":{"User Story":"Closed","Bug":"Closed"}}]},
                 "teamFieldValues":{"field":{"referenceName":"System.AreaPath"},"values":[
                  {"value":"ERP\\\\Time d'Ouro","includeChildren":true},{"value":"ERP\\\\Outro","includeChildren":false}]}}""";
        String q = AdoConnectionService.boardQuery(new ObjectMapper().readTree(def));
        assertThat(q).contains("[System.WorkItemType] IN ('User Story', 'Bug')")
                .contains("[System.State] IN ('New', 'Active', 'Closed')")
                .contains("([System.AreaPath] UNDER 'ERP\\Time d''Ouro' OR [System.AreaPath] = 'ERP\\Outro')")
                .contains("[System.State] NOT IN ('Closed') OR [System.ChangedDate] >= @today - 30");
    }

    @Test
    void noBoardMeansNoQuery() throws Exception {
        assertThat(AdoConnectionService.boardQuery(null)).isNull();
        assertThat(AdoConnectionService.boardQuery(new ObjectMapper().readTree("{\"board\":{\"columns\":[]}}"))).isNull();
    }
}
