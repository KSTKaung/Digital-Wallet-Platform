package com.portfolio.wallet.common.web;

import com.portfolio.wallet.common.correlation.CorrelationId;
import com.portfolio.wallet.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Hidden;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Replaces Spring Boot's default {@code /error} body for errors raised before MVC, such as firewall
 * rejections and exceptions thrown in filters (documentations/06 MVP-ADR-19). It answers with the
 * documented error body and a generic message per status: the original message, exception and path
 * are never read into the response.
 *
 * <p>A direct request to {@code /error}, which is public, carries no error status and gets the
 * ordinary 404.
 *
 * <p>Hidden from the OpenAPI document: it is not an endpoint of the API (documentations/08 §4E).
 */
@Hidden
@RestController
@RequestMapping("${server.error.path:${error.path:/error}}")
public class ApiErrorController implements ErrorController {

  @RequestMapping
  ResponseEntity<ApiErrorResponse> error(HttpServletRequest request) {
    int status =
        request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE) instanceof Integer code
                && code >= 400
            ? code
            : ErrorCode.NOT_FOUND.status().value();
    ErrorCode code = ErrorStatuses.codeFor(status);
    return ResponseEntity.status(status)
        .contentType(MediaType.APPLICATION_JSON)
        .body(
            ApiErrorResponse.of(
                code, ErrorStatuses.messageFor(code), CorrelationId.current().orElse(null)));
  }
}
