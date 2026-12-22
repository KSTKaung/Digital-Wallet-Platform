package com.portfolio.wallet.auth.persistence;

import com.portfolio.wallet.auth.domain.Role;
import com.portfolio.wallet.auth.domain.UserStatus;
import java.util.UUID;

/** An account's id, role and status: no email, phone or credential (MVP-ADR-29). */
public record IdentityRow(UUID id, Role role, UserStatus status) {}
