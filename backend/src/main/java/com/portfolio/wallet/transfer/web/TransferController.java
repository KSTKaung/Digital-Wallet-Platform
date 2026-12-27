package com.portfolio.wallet.transfer.web;

import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.security.ClientAddresses;
import com.portfolio.wallet.common.web.ApiError;
import com.portfolio.wallet.common.web.KnownValues;
import com.portfolio.wallet.common.web.OpenApiDocumentation;
import com.portfolio.wallet.common.web.PageResponse;
import com.portfolio.wallet.transfer.application.TransferCancellationService;
import com.portfolio.wallet.transfer.application.TransferCommand;
import com.portfolio.wallet.transfer.application.TransferPage;
import com.portfolio.wallet.transfer.application.TransferQueryService;
import com.portfolio.wallet.transfer.application.TransferService;
import com.portfolio.wallet.transfer.application.TransferStatusView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Customer transfers (documentations/02 §2.4; doc 06 MVP-ADR-03, -06, -19, -20, -24; doc 08 §4C).
 * The customer is the JWT subject; ids in paths are checked against it in the services, so another
 * customer's transfer is the identical {@code 404}. {@code SecurityConfig} admits only {@code
 * CUSTOMER} on {@code /api/v1/transfers/**}; the annotation is the second layer. Responses are not
 * cached (Spring Security's {@code Cache-Control: no-store}).
 *
 * <ul>
 *   <li>{@code POST /transfers}: {@code Idempotency-Key} required; counted toward the 30-per-minute
 *       money limit per customer (doc 02 §1.8, Q15);
 *   <li>{@code POST /transfers/{id}/cancel}: no {@code Idempotency-Key}; only the general
 *       300-per-minute limit (Q15);
 *   <li>the three reads apply the one visibility rule of Q8.
 * </ul>
 */
@Tag(name = "Transfer", description = "Transfers between customers' wallets")
@SecurityRequirement(name = OpenApiDocumentation.BEARER)
@RestController
@RequestMapping("/api/v1/transfers")
@PreAuthorize("hasRole('CUSTOMER')")
public class TransferController {

  // OpenAPI descriptions (documentations/02 §2.4), never a request value.
  private static final String ONLY_WHILE_HELD =
      "not PENDING_REVIEW, or at or after reviewExpiresAt: the transfer then expires, the hold is"
          + " released and nothing else changes";

  private final TransferService transfers;
  private final TransferCancellationService cancellations;
  private final TransferQueryService queries;

  public TransferController(
      TransferService transfers,
      TransferCancellationService cancellations,
      TransferQueryService queries) {
    this.transfers = transfers;
    this.cancellations = cancellations;
    this.queries = queries;
  }

  @Operation(operationId = "createTransfer", summary = "Transfer to another customer's wallet")
  @ApiResponse(
      responseCode = "201",
      description =
          "COMPLETED (posted, ledgerStatus POSTED) or PENDING_REVIEW (the amount is held until"
              + " reviewExpiresAt). A replay with the same Idempotency-Key and request returns the"
              + " creation-time answer.")
  @ApiError(
      code = ErrorCode.INVALID_AMOUNT,
      when = "zero or negative, more than 2 decimals, too many digits, or below the minimum")
  @ApiError(code = ErrorCode.CURRENCY_MISMATCH, when = "a currency other than THB")
  @ApiError(code = ErrorCode.KYC_REQUIRED, when = "no wallet yet: KYC is not approved")
  @ApiError(
      code = ErrorCode.RISK_BLOCKED,
      when = "the risk assessment blocked the transfer; it is recorded as BLOCKED")
  @ApiError(
      code = ErrorCode.NOT_FOUND,
      when =
          "a missing, frozen or closed recipient wallet, a wrong check digit, or the caller's own"
              + " wallet when it is not ACTIVE; identical in every case")
  @ApiError(
      code = ErrorCode.SELF_TRANSFER,
      when = "the recipient is the caller's own ACTIVE wallet")
  @ApiError(
      code = ErrorCode.IDEMPOTENCY_KEY_REUSED,
      when =
          "the Idempotency-Key was used with a different request; a stored refusal is replayed"
              + " with its own code")
  @ApiError(code = ErrorCode.WALLET_FROZEN, when = "the sender's wallet is frozen")
  @ApiError(code = ErrorCode.SINGLE_LIMIT_EXCEEDED, when = "above the per-transaction maximum")
  @ApiError(
      code = ErrorCode.DAILY_LIMIT_EXCEEDED,
      when = "used plus reserved amounts over the tier's daily limit (Asia/Bangkok day)")
  @ApiError(
      code = ErrorCode.INSUFFICIENT_BALANCE,
      when = "the available balance is lower than the amount")
  @ApiError(
      code = ErrorCode.RATE_LIMITED,
      when = "the caller is over a wallet-lookup window, whatever the recipient")
  @ApiError(code = ErrorCode.SYSTEM_ERROR, when = "the risk evaluation failed; nothing moved")
  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  TransferResponse create(
      @AuthenticationPrincipal Jwt jwt,
      @RequestHeader(name = IdempotencyKeyHeader.NAME, required = false) String idempotencyKey,
      @Valid @RequestBody CreateTransferRequest body,
      HttpServletRequest request) {
    UUID key = IdempotencyKeyHeader.parse(idempotencyKey);
    return TransferResponse.from(
        transfers.create(
            new TransferCommand(
                subject(jwt),
                key,
                body.receiverWalletNumber(),
                body.amount(),
                body.currency(),
                body.description(),
                request.getRemoteAddr())));
  }

  /** Newest first, size 1–100 (doc 02 §1.5). */
  @Operation(
      operationId = "listTransfers",
      summary = "List the caller's transfers",
      description = "The sender sees every status, the receiver only COMPLETED.")
  @GetMapping
  PageResponse<TransferResponse> list(
      @AuthenticationPrincipal Jwt jwt,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "20") @Min(1) @Max(TransferQueryService.MAX_PAGE_SIZE)
          int size) {
    TransferPage result = queries.list(subject(jwt), page, size);
    return PageResponse.of(
        result.items().stream().map(TransferResponse::from).toList(),
        result.page(),
        result.size(),
        result.totalElements(),
        result.totalPages());
  }

  @Operation(
      operationId = "getTransfer",
      summary = "Get one of the caller's transfers",
      description = "A receiver sees only a COMPLETED transfer; anything else is the 404.")
  @GetMapping("/{id}")
  TransferResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
    return TransferResponse.from(queries.get(subject(jwt), id));
  }

  /** {@code {status, ledgerStatus}} (doc 02 §2.4). */
  @Operation(
      operationId = "getTransferStatus",
      summary = "Get a transfer's status",
      description = "The same visibility as getTransfer.")
  @GetMapping("/{id}/status")
  TransferStatusResponse status(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
    TransferStatusView view = queries.status(subject(jwt), id);
    return new TransferStatusResponse(view.status(), view.ledgerStatus());
  }

  /** Only the sender, only while {@code PENDING_REVIEW} and before the deadline. */
  @Operation(
      operationId = "cancelTransfer",
      summary = "Cancel a transfer held for review",
      description = "Only the sender; anyone else gets the 404. No Idempotency-Key.")
  @ApiResponse(responseCode = "200", description = "The cancelled transfer; the hold is released")
  @ApiError(code = ErrorCode.INVALID_TRANSFER_STATE, when = ONLY_WHILE_HELD)
  @PostMapping("/{id}/cancel")
  TransferResponse cancel(
      @AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, HttpServletRequest request) {
    return TransferResponse.from(
        cancellations.cancel(subject(jwt), id, ClientAddresses.parse(request.getRemoteAddr())));
  }

  /** {@code {status, ledgerStatus}}. */
  record TransferStatusResponse(
      @KnownValues({"COMPLETED", "PENDING_REVIEW", "REJECTED", "CANCELLED", "EXPIRED", "BLOCKED"})
          String status,
      @Schema(nullable = true, description = "POSTED for COMPLETED, otherwise null")
          @KnownValues({"POSTED"})
          String ledgerStatus) {}

  private static UUID subject(Jwt jwt) {
    return UUID.fromString(jwt.getSubject());
  }
}
