package com.portfolio.wallet.common.web;

import io.swagger.v3.core.converter.AnnotatedType;
import io.swagger.v3.oas.models.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.lang.annotation.Annotation;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springdoc.core.customizers.PropertyCustomizer;
import org.springframework.stereotype.Component;

/**
 * Describes each schema property from its Bean Validation and {@link KnownValues} annotations
 * (documentations/08 §4T, P19-Q1, P19-Q2). Documentation only; validation is unchanged.
 *
 * <p>swagger-core applies the Bean Validation constraints to a property after this customizer, so
 * the pattern, the minimum length and the known values are recorded here as extensions and set by
 * {@link #apply(Schema)} once the document is complete ({@link OpenApiDocumentation}).
 *
 * <ul>
 *   <li>every {@code @Pattern} of the property, repeated ones too (which swagger-core drops), as
 *       one anchored ECMA-262 pattern ({@link ContractPattern});
 *   <li>a pattern that only lists upper-case words also as a closed {@code enum};
 *   <li>{@code @NotBlank} as {@code minLength: 1} (swagger-core writes {@code @Size}'s 0), and in
 *       words, as whitespace-only values are refused too;
 *   <li>{@code @Size}'s maximum in UTF-16 code units, in words;
 *   <li>{@link KnownValues} appended to the description.
 * </ul>
 */
@Component
public class ContractSchemas implements PropertyCustomizer {

  static final String KNOWN_VALUES_NOTE = "A client shows a value it does not know as received.";

  static final String NOT_BLANK_NOTE = "Must not be blank: whitespace only is refused.";

  /**
   * {@code @Size} counts UTF-16 code units ({@code String.length()}), JSON Schema's {@code
   * maxLength} counts characters, so the server's rule is also given in words.
   */
  static final String SIZE_NOTE =
      "At most %d UTF-16 code units: a character outside the Basic Multilingual Plane, such as an"
          + " emoji, counts as 2.";

  private static final String PATTERN = "x-contract-pattern";
  private static final String MIN_LENGTH = "x-contract-min-length";
  private static final String NOTES = "x-contract-notes";

  // The swagger model's Schema is generic and raw here.
  @SuppressWarnings({"rawtypes", "unchecked"})
  @Override
  public Schema customize(Schema property, AnnotatedType type) {
    Annotation[] annotations = type.getCtxAnnotations();
    if (property == null || annotations == null) {
      return property;
    }
    List<String> patterns = new ArrayList<>();
    boolean notBlank = false;
    Size size = null;
    KnownValues known = null;
    for (Annotation annotation : annotations) {
      if (annotation instanceof Pattern pattern) {
        patterns.add(regexp(pattern));
      } else if (annotation instanceof Pattern.List list) {
        for (Pattern pattern : list.value()) {
          patterns.add(regexp(pattern));
        }
      } else if (annotation instanceof NotBlank) {
        notBlank = true;
      } else if (annotation instanceof Size declared) {
        size = declared;
      } else if (annotation instanceof KnownValues values) {
        known = values;
      }
    }
    List<String> notes = new ArrayList<>();
    if (!patterns.isEmpty()) {
      property.addExtension(PATTERN, ContractPattern.of(patterns));
      if (patterns.size() == 1) {
        ContractPattern.literals(patterns.getFirst())
            .ifPresent(values -> property.setEnum(new ArrayList<>(values)));
      }
    }
    if (notBlank) {
      property.addExtension(MIN_LENGTH, 1);
      notes.add(NOT_BLANK_NOTE);
    }
    if (size != null && size.max() < Integer.MAX_VALUE && isString(property)) {
      notes.add(String.format(java.util.Locale.ROOT, SIZE_NOTE, size.max()));
    }
    if (known != null) {
      String values =
          List.of(known.value()).stream()
              .map(value -> "`" + value + "`")
              .collect(Collectors.joining(", "));
      notes.add("Known values: " + values + ". " + KNOWN_VALUES_NOTE);
    }
    if (!notes.isEmpty()) {
      property.addExtension(NOTES, String.join(" ", notes));
    }
    return property;
  }

  /** A {@code @Pattern} with flags would be published without them, so it is refused. */
  static String regexp(Pattern pattern) {
    if (pattern.flags().length > 0) {
      throw new IllegalArgumentException(
          "pattern " + pattern.regexp() + " has flags, which cannot be published as ECMA-262 here");
    }
    return pattern.regexp();
  }

  private static boolean isString(Schema<?> property) {
    return "string".equals(property.getType())
        || (property.getTypes() != null && property.getTypes().contains("string"));
  }

  /**
   * Sets what {@link #customize} recorded on each property of {@code schema}, and drops the marks.
   */
  @SuppressWarnings({"rawtypes", "unchecked"})
  static void apply(Schema<?> schema) {
    if (schema.getProperties() == null) {
      return;
    }
    for (Schema property : schema.getProperties().values()) {
      Map<String, Object> marks = property.getExtensions();
      if (marks == null) {
        continue;
      }
      if (marks.remove(PATTERN) instanceof String pattern) {
        property.setPattern(pattern);
      }
      if (marks.remove(MIN_LENGTH) instanceof Integer min
          && (property.getMinLength() == null || property.getMinLength() < min)) {
        property.setMinLength(min);
      }
      if (marks.remove(NOTES) instanceof String text) {
        String existing = property.getDescription();
        property.setDescription(
            existing == null || existing.isBlank()
                ? text
                : existing + (existing.endsWith(".") ? " " : ". ") + text);
      }
      if (marks.isEmpty()) {
        property.setExtensions(null);
      }
    }
  }
}
