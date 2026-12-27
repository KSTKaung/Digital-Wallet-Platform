package com.portfolio.wallet.common.web;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Turns the Bean Validation {@code @Pattern}s of one field into the one {@code pattern} the OpenAPI
 * document publishes (documentations/08 §4T, P19-Q2). Java's {@code matches()} checks the whole
 * value, a JSON Schema {@code pattern} any part of it, and JSON Schema patterns are ECMA-262; so
 * each Java regex is translated, anchored, and several are combined with lookaheads: {@code
 * ^(?=(?:A)$)(?:B)$}. The published pattern assumes the {@code u} flag (Unicode property escapes).
 *
 * <p>Only a small, known subset of Java syntax is translated; anything else is refused with an
 * {@link IllegalArgumentException}, which fails the document's generation and its contract test, so
 * a pattern can never be published with a meaning that differs from the server's.
 */
public final class ContractPattern {

  /** The Unicode properties both dialects read the same way with the {@code u} flag. */
  private static final Set<String> PROPERTIES = Set.of("L", "N", "Cc", "Cs", "Cf");

  private static final Pattern LITERALS = Pattern.compile("[A-Z][A-Z_]*(\\|[A-Z][A-Z_]*)*");

  private ContractPattern() {}

  /** The published pattern for a field's Java regexes, in their declaration order. */
  public static String of(List<String> javaRegexes) {
    if (javaRegexes.isEmpty()) {
      throw new IllegalArgumentException("no pattern");
    }
    StringBuilder published = new StringBuilder("^");
    for (int i = 0; i < javaRegexes.size(); i++) {
      String translated = translate(javaRegexes.get(i));
      if (i < javaRegexes.size() - 1) {
        published.append("(?=(?:").append(translated).append(")$)");
      } else {
        published.append("(?:").append(translated).append(")$");
      }
    }
    return published.toString();
  }

  /**
   * The values of a pattern that is only a list of upper-case words ({@code ID_CARD|PASSPORT}), for
   * a closed {@code enum} (P19-Q1); empty for any other pattern.
   */
  public static Optional<List<String>> literals(String javaRegex) {
    Matcher matcher = LITERALS.matcher(javaRegex);
    return matcher.matches() ? Optional.of(List.of(javaRegex.split("\\|"))) : Optional.empty();
  }

  /** One Java regex in ECMA-262 syntax, unanchored. */
  static String translate(String java) {
    String body = java;
    boolean dotAll = false;
    if (body.startsWith("(?s)")) {
      dotAll = true;
      body = body.substring(4);
    }
    StringBuilder out = new StringBuilder();
    boolean inClass = false;
    int i = 0;
    while (i < body.length()) {
      char c = body.charAt(i);
      if (c == '\\') {
        i = escape(java, body, i, out);
        continue;
      }
      if (inClass) {
        if (c == '[' || (c == '&' && i + 1 < body.length() && body.charAt(i + 1) == '&')) {
          throw refused(java, "nested class or intersection");
        }
        if (c == ']') {
          inClass = false;
        }
        out.append(c);
      } else if (c == '[') {
        inClass = true;
        out.append(c);
        if (i + 1 < body.length() && body.charAt(i + 1) == '^') {
          out.append('^');
          i++;
        }
      } else if (c == '.') {
        if (!dotAll) {
          throw refused(java, "'.' without (?s), whose line-terminator rules differ");
        }
        out.append("[\\s\\S]");
      } else if (c == '(') {
        if (i + 1 < body.length() && body.charAt(i + 1) == '?') {
          throw refused(java, "a group construct or an inline flag");
        }
        out.append(c);
      } else if ((c == '*' || c == '+' || c == '?' || c == '}')
          && i + 1 < body.length()
          && body.charAt(i + 1) == '+') {
        throw refused(java, "a possessive quantifier");
      } else if (c == '^' || c == '$') {
        throw refused(java, "an anchor inside the pattern");
      } else {
        out.append(c);
      }
      i++;
    }
    if (inClass) {
      throw refused(java, "an unclosed class");
    }
    return out.toString();
  }

  private static int escape(String java, String body, int at, StringBuilder out) {
    if (at + 1 >= body.length()) {
      throw refused(java, "a trailing backslash");
    }
    char next = body.charAt(at + 1);
    if (next == 'p' || next == 'P') {
      int close = body.indexOf('}', at);
      if (at + 2 >= body.length() || body.charAt(at + 2) != '{' || close < 0) {
        throw refused(java, "a property escape without braces");
      }
      String name = body.substring(at + 3, close);
      if (!PROPERTIES.contains(name)) {
        throw refused(java, "the property \\p{" + name + "}");
      }
      out.append(body, at, close + 1);
      return close + 1;
    }
    if ("+.*?()[]{}|\\^$".indexOf(next) >= 0) {
      out.append('\\').append(next);
      return at + 2;
    }
    throw refused(java, "the escape \\" + next);
  }

  private static IllegalArgumentException refused(String java, String why) {
    return new IllegalArgumentException(
        "pattern " + java + " cannot be published as ECMA-262: " + why);
  }
}
