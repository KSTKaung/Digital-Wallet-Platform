package com.portfolio.wallet.common.web;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * A header the operation's success response carries, declared in the OpenAPI document by {@link
 * OpenApiDocumentation} (documentations/08 §4T). Documentation only.
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface ApiResponseHeader {

  /** The header's name, for example {@code Set-Cookie}. */
  String name();

  /** What it holds and when. */
  String description();
}
