package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.audit.application.AuditCategory;
import com.portfolio.wallet.audit.application.AuditLogFilter;
import com.portfolio.wallet.audit.application.AuditLogPage;
import com.portfolio.wallet.audit.application.AuditLogReadService;
import com.portfolio.wallet.common.error.ErrorCode;
import com.portfolio.wallet.common.web.ApiError;
import com.portfolio.wallet.common.web.OpenApiDocumentation;
import com.portfolio.wallet.common.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The staff audit-log read (documentations/06 MVP-ADR-28; doc 08 §4K). {@code SecurityConfig}
 * admits only {@code ADMIN} and {@code COMPLIANCE_OFFICER} to this path; the annotation is the
 * second layer. Each role reads only its own {@link AuditCategory}, which the service applies to
 * every query; the caller is the JWT subject, and the read is itself audited.
 *
 * <p>{@code GET} only: the audit log is append-only, so there is no write method on this path.
 */
@Tag(name = "Admin", description = "Staff: KYC decisions, transfer reviews, wallet freeze")
@SecurityRequirement(name = OpenApiDocumentation.BEARER)
@RestController
@RequestMapping("/api/v1/admin/audit-logs")
@PreAuthorize("hasAnyRole('ADMIN', 'COMPLIANCE_OFFICER')")
public class AuditLogController {

  private static final String ROLE_ADMIN = "ROLE_ADMIN";
  private static final String ROLE_COMPLIANCE_OFFICER = "ROLE_COMPLIANCE_OFFICER";
  private static final String TIMESTAMP = "ISO-8601 with an offset, e.g. 2026-12-21T00:00:00+07:00";

  private final AuditLogReadService auditLogs;

  public AuditLogController(AuditLogReadService auditLogs) {
    this.auditLogs = auditLogs;
  }

  @Operation(
      operationId = "listAuditLogs",
      summary = "Read the audit log of the caller's category",
      description =
          "ADMIN sees account, session, access and wallet-status actions; COMPLIANCE_OFFICER sees"
              + " KYC, money, risk and investigation actions. Half-open range [from, to) of at"
              + " most 31 days; newest occurredAt first, then id descending. Each successful read"
              + " is audited as AUDIT_LOG_READ.")
  @ApiError(
      code = ErrorCode.VALIDATION_ERROR,
      when =
          "from missing; a timestamp without an offset; from after to; a range over 31 days; an"
              + " action outside the caller's category; a malformed resource; a resourceId or"
              + " actorId that is not a UUID; a result other than SUCCESS, FAILURE or DENIED; page"
              + " or size out of range")
  @GetMapping
  PageResponse<AuditLogResponse> list(
      Authentication authentication,
      @Parameter(
              description = "Inclusive start; " + TIMESTAMP,
              schema = @Schema(format = "date-time"))
          @RequestParam
          String from,
      @Parameter(
              description = "Exclusive end, default the server's current time; " + TIMESTAMP,
              schema = @Schema(format = "date-time"))
          @RequestParam(required = false)
          String to,
      @Parameter(description = "An action of the caller's category") @RequestParam(required = false)
          String action,
      @Parameter(description = "1-60 characters A-Z and _") @RequestParam(required = false)
          String resource,
      @Parameter(schema = @Schema(format = "uuid")) @RequestParam(required = false)
          String resourceId,
      @Parameter(schema = @Schema(format = "uuid")) @RequestParam(required = false) String actorId,
      @Parameter(schema = @Schema(allowableValues = {"SUCCESS", "FAILURE", "DENIED"}))
          @RequestParam(required = false)
          String result,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "20") @Min(1) @Max(AuditLogReadService.MAX_PAGE_SIZE) int size,
      HttpServletRequest request) {
    AuditLogPage found =
        auditLogs.search(
            category(authentication),
            UUID.fromString(authentication.getName()),
            RequestText.clientIp(request),
            new AuditLogFilter(from, to, action, resource, resourceId, actorId, result),
            page,
            size);
    return PageResponse.of(
        found.items().stream().map(AuditLogResponse::from).toList(),
        found.page(),
        found.size(),
        found.totalElements(),
        found.totalPages());
  }

  /**
   * A staff token carries one role. A token with both staff roles has no single category and is
   * refused, rather than given the union of both.
   */
  private static AuditCategory category(Authentication authentication) {
    Set<String> roles =
        authentication.getAuthorities().stream()
            .map(GrantedAuthority::getAuthority)
            .collect(Collectors.toSet());
    boolean admin = roles.contains(ROLE_ADMIN);
    boolean compliance = roles.contains(ROLE_COMPLIANCE_OFFICER);
    if (admin && !compliance) {
      return AuditCategory.ADMIN;
    }
    if (compliance && !admin) {
      return AuditCategory.COMPLIANCE_OFFICER;
    }
    throw new AccessDeniedException("No single staff role");
  }
}
