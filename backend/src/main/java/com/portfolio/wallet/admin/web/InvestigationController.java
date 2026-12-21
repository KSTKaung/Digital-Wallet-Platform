package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.admin.application.InvestigationReviewPage;
import com.portfolio.wallet.admin.application.InvestigationReviewService;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.web.ApiError;
import com.portfolio.wallet.common.web.OpenApiDocumentation;
import com.portfolio.wallet.common.web.PageResponse;
import com.portfolio.wallet.risk.application.InvestigationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Investigations for compliance officers (documentations/06 MVP-ADR-24 Q13; doc 08 §4J, §4F F2).
 * {@code SecurityConfig} admits only {@code COMPLIANCE_OFFICER} to this path before any body is
 * read; the annotation is the second layer. The officer is the JWT subject.
 *
 * <ul>
 *   <li>{@code GET}: the list (all statuses, or {@code OPEN} or {@code CLOSED}; newest first; size
 *       1–100) and the detail;
 *   <li>{@code POST …/close {outcome}}: {@code 200} with the detail as committed; {@code 409
 *       INVALID_INVESTIGATION_STATE} if it is no longer {@code OPEN}. No {@code Idempotency-Key}: a
 *       repeat gets the {@code 409} and changes nothing.
 * </ul>
 *
 * There is no delete: investigations are never deleted.
 */
@Tag(name = "Admin", description = "Staff: KYC decisions, transfer reviews, wallet freeze")
@SecurityRequirement(name = OpenApiDocumentation.BEARER)
@RestController
@RequestMapping("/api/v1/admin/investigations")
@PreAuthorize("hasRole('COMPLIANCE_OFFICER')")
public class InvestigationController {

  private final InvestigationReviewService investigations;

  public InvestigationController(InvestigationReviewService investigations) {
    this.investigations = investigations;
  }

  @Operation(
      operationId = "listInvestigations",
      summary = "List the investigations",
      description = "Newest first (openedAt), then by id. Without status, every investigation.")
  @ApiError(code = ErrorCode.VALIDATION_ERROR, when = "status other than OPEN or CLOSED")
  @GetMapping
  PageResponse<InvestigationSummaryResponse> list(
      @Parameter(schema = @Schema(allowableValues = {"OPEN", "CLOSED"}))
          @RequestParam(required = false)
          String status,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "20") @Min(1) @Max(InvestigationService.MAX_PAGE_SIZE)
          int size) {
    InvestigationReviewPage result = investigations.list(status, page, size);
    return PageResponse.of(
        result.items().stream().map(InvestigationSummaryResponse::from).toList(),
        result.page(),
        result.size(),
        result.totalElements(),
        result.totalPages());
  }

  @Operation(
      operationId = "getInvestigation",
      summary = "Get an investigation",
      description = "With its assessment, the transfer when its row exists, and the sender.")
  @GetMapping("/{investigationId}")
  InvestigationDetailResponse get(@PathVariable UUID investigationId) {
    return InvestigationDetailResponse.from(investigations.get(investigationId));
  }

  @Operation(operationId = "closeInvestigation", summary = "Close an open investigation")
  @ApiResponse(responseCode = "200", description = "The detail as committed.")
  @ApiError(
      code = ErrorCode.VALIDATION_ERROR,
      when = "a missing, blank or invalid outcome, or one over 500 characters")
  @ApiError(code = ErrorCode.INVALID_INVESTIGATION_STATE, when = "no longer OPEN")
  @PostMapping("/{investigationId}/close")
  InvestigationDetailResponse close(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable UUID investigationId,
      @RequestBody CloseInvestigationRequest body,
      HttpServletRequest request) {
    return InvestigationDetailResponse.from(
        investigations.close(
            UUID.fromString(jwt.getSubject()),
            investigationId,
            body.outcome(),
            RequestText.clientIp(request)));
  }
}
