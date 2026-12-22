package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.admin.application.CustomerSearchService;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.web.ApiError;
import com.portfolio.wallet.common.web.OpenApiDocumentation;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The ADMIN customer search and the status read (documentations/06 MVP-ADR-29; doc 08 §4L). {@code
 * SecurityConfig} admits only {@code ADMIN} to {@code /admin/customers/**} before any body is read;
 * the annotation is the second layer. The admin is the JWT subject.
 *
 * <p>The search is a {@code POST} with a body, so no search term is ever in a URL, an access log or
 * browser history (B-Q1); it is not a money request, so it takes no {@code Idempotency-Key}. The
 * body has no Bean Validation: the service validates after counting the request (B-Q5). Freeze and
 * unfreeze stay in {@link CustomerWalletController}, unchanged (B-Q6).
 */
@Tag(name = "Admin", description = "Staff: KYC decisions, transfer reviews, wallet freeze")
@SecurityRequirement(name = OpenApiDocumentation.BEARER)
@RestController
@RequestMapping("/api/v1/admin/customers")
@PreAuthorize("hasRole('ADMIN')")
public class CustomerSearchController {

  private final CustomerSearchService search;

  public CustomerSearchController(CustomerSearchService search) {
    this.search = search;
  }

  @Operation(
      operationId = "searchCustomer",
      summary = "Find one customer by exact email or wallet number",
      description =
          "Exactly one of email and walletNumber. Every request that reaches the service counts"
              + " toward the limit of 10 per minute per ADMIN (a sliding window), a 400 included;"
              + " a 429 is not counted. Each counted search is audited as CUSTOMER_SEARCH, never"
              + " with the search term.")
  @ApiError(
      code = ErrorCode.VALIDATION_ERROR,
      when =
          "both or neither of email and walletNumber, a malformed email, or a wallet number that"
              + " is not 11 digits; counted toward the limit")
  @ApiError(
      code = ErrorCode.NOT_FOUND,
      when =
          "no customer with this email or wallet number, a wrong check digit, a staff account or"
              + " an account not yet verified; identical in every case")
  @ApiError(code = ErrorCode.RATE_LIMITED, when = "over the per-ADMIN search window")
  @PostMapping("/search")
  CustomerSummaryResponse searchCustomer(
      @AuthenticationPrincipal Jwt jwt,
      @RequestBody CustomerSearchRequest body,
      HttpServletRequest request) {
    return CustomerSummaryResponse.from(
        search.search(
            admin(jwt), body.email(), body.walletNumber(), RequestText.clientIp(request)));
  }

  @Operation(
      operationId = "getCustomerWalletSummary",
      summary = "Read a customer's summary and wallet status again",
      description =
          "The search's summary by customer id, for reading the wallet status again after a"
              + " freeze or unfreeze. Not counted by the search limit; audited as"
              + " CUSTOMER_WALLET_READ.")
  @ApiError(
      code = ErrorCode.NOT_FOUND,
      when = "no such customer, a staff account or an account not yet verified; identical")
  @GetMapping("/{customerId}/wallet")
  CustomerSummaryResponse getCustomerWalletSummary(
      @AuthenticationPrincipal Jwt jwt, @PathVariable UUID customerId, HttpServletRequest request) {
    return CustomerSummaryResponse.from(
        search.walletRead(admin(jwt), customerId, RequestText.clientIp(request)));
  }

  private static UUID admin(Jwt jwt) {
    return UUID.fromString(jwt.getSubject());
  }
}
