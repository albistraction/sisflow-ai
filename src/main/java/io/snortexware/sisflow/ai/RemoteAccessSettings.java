package io.snortexware.sisflow.ai;

import jakarta.persistence.*;
import lombok.*;

import java.time.OffsetDateTime;
import java.util.UUID;

/** The tenant's private RustDesk server. Nothing here is secret (the public key is meant to be shared with clients). */
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
@Entity @Table(name = "remote_access_settings")
public class RemoteAccessSettings {
    @Id @Column(name = "tenant_id", columnDefinition = "uuid", nullable = false) private UUID tenantId;
    @Column(name = "rustdesk_id_server") private String idServer;
    @Column(name = "rustdesk_relay_server") private String relayServer;
    @Column(name = "rustdesk_api_server") private String apiServer;
    @Column(name = "rustdesk_public_key") private String publicKey;
    @Column(name = "rustdesk_web_client_url") private String webClientUrl;
    /** How to open a session in the browser; placeholders {webClient} {id} {idServer} {key}. */
    @Column(name = "rustdesk_link_template") private String linkTemplate;
    /** "Export server config" string from the RustDesk client, applied by `sisflow-agent rustdesk setup`. */
    @Column(name = "rustdesk_config_string") private String configString;
    @Column(name = "updated_at") private OffsetDateTime updatedAt;
}
