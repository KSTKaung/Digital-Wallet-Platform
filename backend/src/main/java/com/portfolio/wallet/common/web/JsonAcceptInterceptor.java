package com.portfolio.wallet.common.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.mvc.condition.ProducesRequestCondition;

/**
 * Refuses a request whose {@code Accept} rules out JSON before its controller runs (doc 08 §4O,
 * P14-Q7). The API answers only JSON, and Spring would otherwise find that out only when writing
 * the answer, after the work is done: a money movement would commit and its key be stored, and the
 * client would still be told {@code 406}, which doc 02 §1.4 says leaves no record.
 *
 * <p>The match is Spring's own {@code produces} matching, so wildcards, quality values and an
 * unreadable {@code Accept} behave as they would for {@code produces = "application/json"} on every
 * mapping. Only controller methods are checked: a path with no endpoint keeps its {@code 404}.
 */
final class JsonAcceptInterceptor implements HandlerInterceptor {

  private static final ProducesRequestCondition JSON =
      new ProducesRequestCondition(MediaType.APPLICATION_JSON_VALUE);

  @Override
  public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
      throws HttpMediaTypeNotAcceptableException {
    if (handler instanceof HandlerMethod && JSON.getMatchingCondition(request) == null) {
      throw new HttpMediaTypeNotAcceptableException(List.of(MediaType.APPLICATION_JSON));
    }
    return true;
  }
}
