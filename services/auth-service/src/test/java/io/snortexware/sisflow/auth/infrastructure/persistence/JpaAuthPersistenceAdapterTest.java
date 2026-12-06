package io.snortexware.sisflow.auth.infrastructure.persistence;

import io.snortexware.sisflow.auth.domain.model.Tenant;
import io.snortexware.sisflow.auth.domain.model.UserAccount;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class JpaAuthPersistenceAdapterTest {
    @Mock SpringDataUserAccountRepository users;
    @Mock SpringDataRefreshTokenRepository refreshTokens;
    @Mock SpringDataEmailConfirmationTokenRepository confirmationTokens;
    @Mock SpringDataPasswordResetTokenRepository resetTokens;
    @Mock SpringDataLoginAttemptRepository loginAttempts;
    @Mock SpringDataUserRoleRepository userRoles;
    @Mock SpringDataTenantRepository tenants;
    @InjectMocks JpaAuthPersistenceAdapter adapter;

    @Test
    void flushesUserBeforeJdbcWorkspaceBootstrapCanRun() {
        UserAccount user = new UserAccount();
        when(users.saveAndFlush(user)).thenReturn(user);

        adapter.saveUser(user);

        verify(users).saveAndFlush(user);
    }

    @Test
    void flushesTenantBeforeUserForeignKeyCanBeInserted() {
        Tenant tenant = new Tenant();
        when(tenants.saveAndFlush(tenant)).thenReturn(tenant);

        adapter.saveTenant(tenant);

        verify(tenants).saveAndFlush(tenant);
    }
}
