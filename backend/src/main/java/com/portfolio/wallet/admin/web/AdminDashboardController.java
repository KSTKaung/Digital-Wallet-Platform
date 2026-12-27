package com.portfolio.wallet.admin.web;

import com.portfolio.wallet.admin.application.AdminDashboardService;
import com.portfolio.wallet.common.web.OpenApiDocumentation;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The admin dashboard (documentations/02 §2.7; doc 06 MVP-ADR-30; doc 08 §4S). {@code
 * SecurityConfig} admits only {@code ADMIN}; the annotation is the second layer. Read-only and
 * never cached (Spring Security's {@code Cache-Control: no-store}).
 */
@Tag(name = "Admin", description = "Staff: KYC decisions, transfer reviews, wallet freeze")
@SecurityRequirement(name = OpenApiDocumentation.BEARER)
@RestController
@PreAuthorize("hasRole('ADMIN')")
public class AdminDashboardController {

  private final AdminDashboardService dashboard;

  public AdminDashboardController(AdminDashboardService dashboard) {
    this.dashboard = dashboard;
  }

  @Operation(
      operationId = "getAdminDashboard",
      summary = "Read the admin dashboard figures",
      description =
          "Counts and exact THB sums from one snapshot: customer accounts and wallets per status,"
              + " today's completed movements (Asia/Bangkok day), transfers that ended without a"
              + " posting, risk blocks, work waiting, and this instance's last reconciliation run.")
  @ApiResponse(responseCode = "200", description = "The figures")
  @GetMapping("/api/v1/admin/dashboard")
  AdminDashboardResponse read() {
    return AdminDashboardResponse.from(dashboard.read());
  }
}
