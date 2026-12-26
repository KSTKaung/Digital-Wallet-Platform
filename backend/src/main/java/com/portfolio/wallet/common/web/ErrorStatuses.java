package com.portfolio.wallet.common.web;

import com.portfolio.wallet.common.error.ErrorCode;

/**
 * One answer per HTTP status for errors that carry no error code of their own: the same code and
 * generic message whether the error was raised before MVC ({@link ApiErrorController}) or inside it
 * ({@link GlobalExceptionHandler}; documentations/06 MVP-ADR-19, doc 08 §4O P14-Q1, Q2). The
 * original exception's text is never used, because some of it echoes request values.
 */
final class ErrorStatuses {

  private ErrorStatuses() {}

  /** A status without a code of its own keeps that status, under the nearest generic code. */
  static ErrorCode codeFor(int status) {
    return switch (status) {
      case 401 -> ErrorCode.UNAUTHORIZED;
      case 403 -> ErrorCode.FORBIDDEN;
      case 404 -> ErrorCode.NOT_FOUND;
      case 405 -> ErrorCode.METHOD_NOT_ALLOWED;
      case 413 -> ErrorCode.PAYLOAD_TOO_LARGE;
      case 415 -> ErrorCode.UNSUPPORTED_MEDIA_TYPE;
      case 429 -> ErrorCode.RATE_LIMITED;
      default -> status >= 500 ? ErrorCode.SYSTEM_ERROR : ErrorCode.VALIDATION_ERROR;
    };
  }

  static String messageFor(ErrorCode code) {
    return switch (code) {
      case UNAUTHORIZED -> "Authentication required";
      case FORBIDDEN -> "Access denied";
      case NOT_FOUND -> "Resource not found";
      case METHOD_NOT_ALLOWED -> "Method not allowed";
      case PAYLOAD_TOO_LARGE -> RequestBodyLimitFilter.MESSAGE;
      case UNSUPPORTED_MEDIA_TYPE -> "Unsupported media type";
      case RATE_LIMITED -> "Too many requests";
      case VALIDATION_ERROR -> "Invalid request";
      default -> "An unexpected error occurred";
    };
  }
}
