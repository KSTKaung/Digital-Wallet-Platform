/**
 * Deliberately violating JPA and Spring classes used only by {@code ArchitectureRulesSelfTest}.
 *
 * <p>They live outside {@code com.portfolio.wallet} on purpose: Spring Boot scans that package,
 * including test classes, for components, and the fixtures must never be picked up as beans.
 */
package com.portfolio.jpafixture;
