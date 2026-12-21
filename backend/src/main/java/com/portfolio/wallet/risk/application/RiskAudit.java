package com.portfolio.wallet.risk.application;

import com.portfolio.wallet.audit.application.ActorType;
import com.portfolio.wallet.audit.application.AuditEntry;
import com.portfolio.wallet.audit.application.AuditResult;
import java.net.InetAddress;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Builds this module's audit entries (documentations/06 MVP-ADR-24 "Audit of risk decisions", owner
 * 2026-11-09). A risk decision records the decision, the assessment id (the resource), the sender
 * as the actor and whether an investigation was opened; never the amount, the score, rule codes or
 * weights, which stay in the {@code risk} schema. The close of an investigation (doc 08 §4J.2 I-Q6)
 * records the officer as the actor, the investigation id (the resource) and the status change;
 * never the outcome text, which stays in {@code risk.investigations}.
 */
final class RiskAudit {

  static final String RISK_ASSESSMENT = "RISK_ASSESSMENT";
  static final String RISK_DECISION = "RISK_DECISION";
  static final String INVESTIGATION = "INVESTIGATION";
  static final String INVESTIGATION_CLOSE = "INVESTIGATION_CLOSE";

  private static final String STATUS = "status";

  private RiskAudit() {}

  /**
   * A compliance officer closed an {@code OPEN} investigation. Only a successful close is audited
   * (I-Q6); the outcome text is never part of the entry.
   *
   * @param clientIp the officer's address; null when none was passed
   */
  static AuditEntry investigationClosed(
      UUID officerId, InetAddress clientIp, UUID investigationId) {
    return AuditEntry.of(ActorType.STAFF, INVESTIGATION_CLOSE, INVESTIGATION, AuditResult.SUCCESS)
        .withActor(officerId)
        .withClientIp(clientIp)
        .withResourceId(investigationId.toString())
        .withOldValue(Map.of(STATUS, "OPEN"))
        .withNewValue(Map.of(STATUS, "CLOSED"));
  }

  /**
   * A committed assessment of the sender's transfer.
   *
   * @param clientIp the client's address, as the money audits record it; null when none was passed
   */
  static AuditEntry decided(
      UUID senderId,
      InetAddress clientIp,
      UUID assessmentId,
      AssessmentDecision decision,
      boolean investigationOpened) {
    Map<String, Object> value = new LinkedHashMap<>();
    value.put("decision", decision.name());
    value.put("investigationOpened", investigationOpened);
    return AuditEntry.of(ActorType.CUSTOMER, RISK_DECISION, RISK_ASSESSMENT, AuditResult.SUCCESS)
        .withActor(senderId)
        .withClientIp(clientIp)
        .withResourceId(assessmentId.toString())
        .withNewValue(value);
  }
}
