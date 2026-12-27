package com.portfolio.wallet.transaction.web;

import com.portfolio.wallet.common.error.ApiException;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.web.OpenApiDocumentation;
import com.portfolio.wallet.common.web.PageResponse;
import com.portfolio.wallet.transaction.application.HistoryType;
import com.portfolio.wallet.transaction.application.TransactionFilter;
import com.portfolio.wallet.transaction.application.TransactionHistoryService;
import com.portfolio.wallet.transaction.application.TransactionPage;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The customer's history, read from the ledger (documentations/02 §1.5, §2.4 "MVP history"; doc 06
 * MVP-ADR-11 amendment). The customer is the JWT subject and the endpoint takes no id, so only the
 * caller's own entries can be listed. {@code SecurityConfig} admits only {@code CUSTOMER} on {@code
 * /api/v1/transactions/**}; the annotation is the second layer. There is no {@code GET
 * /transactions/{id}} in the MVP. The filters and the monthly totals: doc 08 §4R. Responses are not
 * cached (Spring Security's {@code Cache-Control: no-store}).
 */
@Tag(name = "Transaction", description = "The caller's history, read from the ledger")
@SecurityRequirement(name = OpenApiDocumentation.BEARER)
@RestController
@RequestMapping("/api/v1/transactions")
@PreAuthorize("hasRole('CUSTOMER')")
public class TransactionController {

  private final TransactionHistoryService history;

  public TransactionController(TransactionHistoryService history) {
    this.history = history;
  }

  /** Newest first, size 1–100 (doc 02 §1.5), optionally filtered (doc 08 §4R P17-Q2, P17-Q3). */
  @Operation(
      operationId = "listTransactions",
      summary = "List the caller's completed movements",
      description =
          "Newest first; an empty page before KYC approval. Optional filters: type (repeatable),"
              + " and from and to, inclusive business days (Asia/Bangkok) of postedAt.")
  @GetMapping
  PageResponse<TransactionResponse> list(
      @AuthenticationPrincipal Jwt jwt,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "20") @Min(1) @Max(TransactionHistoryService.MAX_PAGE_SIZE)
          int size,
      @Parameter(description = "Keep only these item types; repeat the parameter for several")
          @RequestParam(name = "type", required = false)
          List<HistoryType> types,
      @Parameter(description = "First business day kept (Asia/Bangkok), inclusive, YYYY-MM-DD")
          @RequestParam(required = false)
          @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          LocalDate from,
      @Parameter(description = "Last business day kept (Asia/Bangkok), inclusive, YYYY-MM-DD")
          @RequestParam(required = false)
          @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          LocalDate to) {
    TransactionFilter filter = new TransactionFilter(types(types), from, to);
    TransactionPage result = history.list(UUID.fromString(jwt.getSubject()), filter, page, size);
    return PageResponse.of(
        result.items().stream().map(TransactionResponse::from).toList(),
        result.page(),
        result.size(),
        result.totalElements(),
        result.totalPages());
  }

  /**
   * Money in and money out per business month, ending with the current one (doc 08 §4R P17-Q5,
   * P17-Q6).
   */
  @Operation(
      operationId = "getMonthlyTransactionTotals",
      summary = "The caller's money in and money out per month",
      description =
          "Consecutive business months (Asia/Bangkok, by postedAt) ending with the current one,"
              + " oldest first, every month present; 0.00 for every month before KYC approval.")
  @GetMapping("/monthly-totals")
  MonthlyTotalsResponse monthlyTotals(
      @AuthenticationPrincipal Jwt jwt,
      @RequestParam(defaultValue = "6") @Min(1) @Max(TransactionHistoryService.MAX_MONTHS)
          int months) {
    return MonthlyTotalsResponse.from(
        history.monthlyTotals(UUID.fromString(jwt.getSubject()), months));
  }

  /**
   * A single empty value ({@code ?type=}) binds as an empty list, so no filter, as an empty {@code
   * from} or {@code to} is no bound; an empty value next to others ({@code ?type=DEPOSIT&type=})
   * binds as a null element and is refused like any other unknown type.
   */
  private static Set<HistoryType> types(List<HistoryType> types) {
    if (types == null) {
      return Set.of();
    }
    if (types.stream().anyMatch(Objects::isNull)) {
      throw new ApiException(ErrorCode.VALIDATION_ERROR, "type: invalid value");
    }
    return Set.copyOf(types);
  }
}
