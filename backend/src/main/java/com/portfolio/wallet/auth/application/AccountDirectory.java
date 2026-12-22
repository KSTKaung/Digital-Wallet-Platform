package com.portfolio.wallet.auth.application;

import com.portfolio.wallet.auth.domain.EmailAddress;
import com.portfolio.wallet.auth.persistence.IdentityRow;
import com.portfolio.wallet.auth.persistence.UserRepository;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Read-only account lookups for the staff customer search (documentations/06 MVP-ADR-29; doc 08
 * §4L.3 step 2). It returns an account's id, role and status only, never its email, and changes
 * nothing; the auth module depends on none of its callers. Nothing is logged.
 */
@Service
public class AccountDirectory {

  private final UserRepository users;

  public AccountDirectory(UserRepository users) {
    this.users = Objects.requireNonNull(users, "users");
  }

  /**
   * The account with exactly this email, matched in its canonical form ({@link
   * EmailAddress#canonical}), as login and registration match it.
   *
   * @param email an address the caller has already checked for its format
   */
  public Optional<AccountView> findByEmail(String email) {
    Objects.requireNonNull(email, "email");
    return users.findIdentityByEmail(EmailAddress.canonical(email)).map(AccountDirectory::view);
  }

  public Optional<AccountView> findById(UUID id) {
    Objects.requireNonNull(id, "id");
    return users.findIdentityById(id).map(AccountDirectory::view);
  }

  private static AccountView view(IdentityRow row) {
    return new AccountView(row.id(), row.role().name(), row.status().name());
  }
}
