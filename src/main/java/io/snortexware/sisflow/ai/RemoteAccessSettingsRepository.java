package io.snortexware.sisflow.ai;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;

public interface RemoteAccessSettingsRepository extends JpaRepository<RemoteAccessSettings, UUID> {}
