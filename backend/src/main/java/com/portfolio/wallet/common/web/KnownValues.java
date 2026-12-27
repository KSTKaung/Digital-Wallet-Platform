package com.portfolio.wallet.common.web;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The values a response field can hold today, published in its OpenAPI description rather than as a
 * closed {@code enum} (documentations/08 §4T, P19-Q1): a value added later stays an additive change
 * in v1 (documentations/02 §1.9), and a client shows a value it does not know as received.
 * Documentation only; nothing checks a response against it at runtime ({@code OpenApiAccuracyIT}
 * compares the lists with the domain's values).
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({
  ElementType.FIELD,
  ElementType.METHOD,
  ElementType.PARAMETER,
  ElementType.RECORD_COMPONENT
})
public @interface KnownValues {

  /** The values, in the order the description lists them. */
  String[] value();
}
