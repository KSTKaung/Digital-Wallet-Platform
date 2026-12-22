package com.portfolio.wallet.auth.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.auth.domain.Role;
import com.portfolio.wallet.auth.domain.UserStatus;
import com.portfolio.wallet.auth.persistence.IdentityRow;
import com.portfolio.wallet.auth.persistence.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** {@link AccountDirectory} (MVP-ADR-29): canonical email match; id, role and status only. */
class AccountDirectoryTest {

  private static final UUID ID = UUID.randomUUID();

  private final UserRepository users = mock(UserRepository.class);
  private final AccountDirectory directory = new AccountDirectory(users);

  @Test
  void theEmailIsMatchedInItsCanonicalForm() {
    when(users.findIdentityByEmail("somchai@example.com"))
        .thenReturn(Optional.of(new IdentityRow(ID, Role.CUSTOMER, UserStatus.ACTIVE)));

    Optional<AccountView> found = directory.findByEmail("SomChai@Example.COM");

    assertThat(found).contains(new AccountView(ID, "CUSTOMER", "ACTIVE"));
    verify(users).findIdentityByEmail("somchai@example.com");
  }

  @Test
  void anUnknownEmailIsEmpty() {
    when(users.findIdentityByEmail(anyString())).thenReturn(Optional.empty());

    assertThat(directory.findByEmail("nobody@example.com")).isEmpty();
  }

  @Test
  void anAccountIsFoundById() {
    when(users.findIdentityById(ID))
        .thenReturn(
            Optional.of(new IdentityRow(ID, Role.CUSTOMER, UserStatus.PENDING_VERIFICATION)));

    AccountView view = directory.findById(ID).orElseThrow();

    assertThat(view.isCustomer()).isTrue();
    assertThat(view.isPendingVerification()).isTrue();
  }

  @Test
  void staffAndVerifiedAccountsAreTold() {
    AccountView admin = new AccountView(ID, "ADMIN", "ACTIVE");
    AccountView frozen = new AccountView(ID, "CUSTOMER", "FROZEN");

    assertThat(admin.isCustomer()).isFalse();
    assertThat(admin.isPendingVerification()).isFalse();
    assertThat(frozen.isCustomer()).isTrue();
    assertThat(frozen.isPendingVerification()).isFalse();
  }
}
