package com.portfolio.jpafixture.transfer.domain;

import jakarta.persistence.Embeddable;

/**
 * Violation: a financial domain class that uses a JPA mapping annotation other than {@code @Entity}
 * (documentations/06 MVP-ADR-07). It replaced a Hibernate {@code @Immutable} fixture when Hibernate
 * left the classpath (documentations/08 §4F F3); the rule still refuses {@code org.hibernate..}.
 */
@Embeddable
public class EmbeddableTransferRecord {}
