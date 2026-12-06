package io.snortexware.sisflow.ai;

import io.snortexware.sisflow.entities.ScmIntegration.Provider;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class RepoRefTest {

    private static String slug(String remote) { return RepoRef.parse(remote).map(RepoRef::slug).orElse(null); }

    @Test
    void parsesGitHubRemotes() {
        assertThat(slug("https://github.com/Albistraction/Dispeak.git")).isEqualTo("github.com/albistraction/dispeak");
        assertThat(slug("git@github.com:albistraction/dispeak.git")).isEqualTo("github.com/albistraction/dispeak");
        assertThat(slug("ssh://git@github.com/albistraction/dispeak")).isEqualTo("github.com/albistraction/dispeak");
        assertThat(slug("https://user:tok@github.com/a/b/")).isEqualTo("github.com/a/b");
        assertThat(RepoRef.parse("https://github.com/a/b").orElseThrow().provider()).isEqualTo(Provider.GITHUB);
    }

    @Test
    void parsesGitHubEnterpriseRemotes() {
        RepoRef ref = RepoRef.parse("git@github.acme.corp:team/api.git").orElseThrow();
        assertThat(ref.provider()).isEqualTo(Provider.GITHUB_ENTERPRISE);
        assertThat(ref.slug()).isEqualTo("github.acme.corp/team/api");
        assertThat(ref.cloneUrl()).isEqualTo("https://github.acme.corp/team/api.git");
        assertThat(slug("ssh://git@github.acme.corp:7999/team/api.git")).isEqualTo("github.acme.corp/team/api");
    }

    @Test
    void parsesAzureReposRemotes() {
        String expected = "dev.azure.com/acme/my project/web";
        assertThat(slug("https://acme@dev.azure.com/acme/My%20Project/_git/web")).isEqualTo(expected);
        assertThat(slug("git@ssh.dev.azure.com:v3/acme/My%20Project/web")).isEqualTo(expected);
        assertThat(slug("https://acme.visualstudio.com/My%20Project/_git/web")).isEqualTo(expected);
        assertThat(slug("https://acme.visualstudio.com/DefaultCollection/My%20Project/_git/web")).isEqualTo(expected);
        RepoRef ref = RepoRef.parse("https://dev.azure.com/acme/Proj/_git/web").orElseThrow();
        assertThat(ref.provider()).isEqualTo(Provider.AZURE_REPOS);
        assertThat(ref.adoOrganization()).isEqualTo("acme");
        assertThat(ref.adoProject()).isEqualTo("Proj");
        assertThat(ref.webUrl()).isEqualTo("https://dev.azure.com/acme/Proj/_git/web");
    }

    @Test
    void rejectsInvalidRemotes() {
        for (String bad : new String[] {null, "", "not a url", "https://github.com/onlyowner", "https://github.com/a/b/c",
                "https://github.com/../b", "C:\\code\\repo", "https://dev.azure.com/acme/_git/web", "file:///tmp/repo"}) {
            assertThat(RepoRef.parse(bad)).as(String.valueOf(bad)).isEmpty();
        }
    }

    @Test
    void projectKeysAreUnique() {
        assertThat(RepositoryService.uniqueKey("dispeak", Set.of())).isEqualTo("DISPEAK");
        assertThat(RepositoryService.uniqueKey("dispeak", Set.of("DISPEAK", "DISPEAK2"))).isEqualTo("DISPEAK3");
        assertThat(RepositoryService.uniqueKey("my-very-long-repository", Set.of())).isEqualTo("MYVERYLONG");
        assertThat(RepositoryService.uniqueKey("---", Set.of())).isEqualTo("REPO");
    }
}
