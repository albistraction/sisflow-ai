package io.snortexware.sisflow.services;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.*;

class JenkinsRemoteClientTest {
    @Test void rejectsHttpUnlessOperatorExplicitlyEnablesIt() {
        JenkinsRemoteClient client = new JenkinsRemoteClient(new ObjectMapper(), false, true, "");
        assertThatThrownBy(() -> client.normalizeAndValidateBaseUrl("http://jenkins.example.com"))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void rejectsLoopbackEvenWhenPrivateNetworksAreEnabled() {
        JenkinsRemoteClient client = new JenkinsRemoteClient(new ObjectMapper(), true, true, "");
        assertThatThrownBy(() -> client.normalizeAndValidateBaseUrl("http://127.0.0.1:8080"))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void enforcesConfiguredHostAllowlistBeforeNetworkCalls() {
        JenkinsRemoteClient client = new JenkinsRemoteClient(new ObjectMapper(), true, true, "jenkins.internal");
        assertThatThrownBy(() -> client.normalizeAndValidateBaseUrl("https://not-allowed.example"))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("allow-listed");
    }
}
