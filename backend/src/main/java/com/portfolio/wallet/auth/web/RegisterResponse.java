package com.portfolio.wallet.auth.web;

import com.portfolio.wallet.common.web.KnownValues;

/** Identical for a new and an existing account (documentations/06 MVP-ADR-23). */
record RegisterResponse(String email, @KnownValues({"PENDING_VERIFICATION"}) String status) {}
