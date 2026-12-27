package com.portfolio.wallet.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.portfolio.wallet.auth.domain.UserStatus;
import com.portfolio.wallet.support.PostgresTestDatabase;
import com.portfolio.wallet.transfer.domain.TransferStatus;
import com.portfolio.wallet.user.domain.KycStatus;
import com.portfolio.wallet.wallet.domain.WalletStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.lang.reflect.RecordComponent;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.MethodParameter;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The OpenAPI document says what the server accepts and returns (documentations/08 §4T; design spec
 * 07 D-19, D-22, D-27, D-28, D-30): patterns, minimum lengths, value sets, headers and the shared
 * error responses, checked against the request records, the domain values and the filters. {@code
 * OpenApiContractIT} checks that the committed file is the generated one.
 */
@SpringBootTest(properties = "springdoc.api-docs.enabled=true")
@AutoConfigureMockMvc
class OpenApiAccuracyIT {

  static final Path EXAMPLES = Path.of("..", "openapi", "pattern-examples.json");

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    PostgresTestDatabase.register(registry);
  }

  @Autowired MockMvc mvc;
  @Autowired JsonMapper jsonMapper;

  @Autowired
  @Qualifier("requestMappingHandlerMapping")
  RequestMappingHandlerMapping handlers;

  private JsonNode document;
  private JsonNode schemas;

  @BeforeEach
  void fetchTheGeneratedDocument() throws Exception {
    document =
        jsonMapper.readTree(
            mvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8));
    schemas = document.path("components").path("schemas");
  }

  // Patterns (P19-Q2) ------------------------------------------------------------------------

  @Test
  void everyBeanValidationPatternIsPublishedAnchoredAndCombined() {
    Map<String, List<String>> javaPatterns = javaPatterns();
    assertThat(javaPatterns).isNotEmpty();
    javaPatterns.forEach(
        (field, regexes) ->
            assertThat(property(field).path("pattern").asString())
                .as(field)
                .isEqualTo(ContractPattern.of(regexes)));
  }

  /** The patterns written by hand agree with the server's own format check. */
  @Test
  void theWalletNumberPatternsMatchTheServersFormatCheck() {
    java.util.regex.Pattern lookup =
        java.util.regex.Pattern.compile(
            parameter("GET /api/v1/wallets/lookup", "walletNumber")
                .path("schema")
                .path("pattern")
                .asString());
    java.util.regex.Pattern search =
        java.util.regex.Pattern.compile(
            property("CustomerSearchRequest.walletNumber").path("pattern").asString());
    for (String value :
        List.of(
            "12345678901",
            "00000000000",
            "1234567890",
            "123456789012",
            "1234567890a",
            "١٢٣٤٥٦٧٨٩٠١",
            " 12345678901")) {
      boolean server = com.portfolio.wallet.wallet.domain.WalletNumber.hasValidFormat(value);
      assertThat(lookup.matcher(value).matches()).as(value).isEqualTo(server);
      assertThat(search.matcher(value).matches()).as(value).isEqualTo(server);
    }
  }

  @Test
  void noInternalMarkIsLeftInTheDocument() {
    assertThat(document.toString()).doesNotContain("x-contract-");
  }

  @Test
  void everyPublishedPatternIsAnchored() {
    List<String> patterns = new ArrayList<>();
    collectPatterns(document, patterns);
    assertThat(patterns).hasSizeGreaterThan(25);
    assertThat(patterns).allSatisfy(p -> assertThat(p).startsWith("^").endsWith("$"));
  }

  /** The Java side of the shared examples; openapiPatterns.test.ts runs them as ECMA-262. */
  @Test
  void theServersRulesGiveTheExpectedAnswerForEveryExample() throws Exception {
    JsonNode fields = jsonMapper.readTree(Files.readString(EXAMPLES)).path("fields");
    Map<String, List<String>> javaPatterns = javaPatterns();
    assertThat(fields.propertyNames()).containsExactlyInAnyOrderElementsOf(javaPatterns.keySet());
    javaPatterns.forEach(
        (field, regexes) -> {
          for (String verdict : List.of("accept", "refuse")) {
            for (JsonNode example : fields.path(field).path(verdict)) {
              boolean matches =
                  regexes.stream()
                      .allMatch(
                          regex -> java.util.regex.Pattern.matches(regex, example.asString()));
              assertThat(matches)
                  .as(field + " " + verdict + " " + example)
                  .isEqualTo(verdict.equals("accept"));
            }
          }
        });
  }

  // Lengths and names -------------------------------------------------------------------------

  @Test
  void notBlankFieldsNeedAtLeastOneCharacter() {
    List<String> notBlank = new ArrayList<>();
    requestRecords()
        .forEach(
            (name, type) -> {
              for (RecordComponent component : type.getRecordComponents()) {
                if (field(type, component).isAnnotationPresent(NotBlank.class)) {
                  notBlank.add(name + "." + component.getName());
                }
              }
            });
    assertThat(notBlank).contains("KycApplicationRequest.firstName", "RejectKycRequest.reason");
    for (String field : notBlank) {
      assertThat(property(field).path("minLength").asInt()).as(field).isGreaterThanOrEqualTo(1);
    }
    for (String name : List.of("firstName", "lastName")) {
      assertThat(property("KycApplicationRequest." + name).path("description").asString())
          .contains(
              "at least one letter",
              "zero-width joiner",
              ContractSchemas.NOT_BLANK_NOTE,
              "At most 100 UTF-16 code units");
    }
    for (String field : notBlank) {
      assertThat(property(field).path("description").asString())
          .as(field)
          .contains(ContractSchemas.NOT_BLANK_NOTE);
    }
    assertThat(property("RejectKycRequest.reason").path("description").asString())
        .contains("At most 500 UTF-16 code units");
  }

  // Value sets (P19-Q1) -----------------------------------------------------------------------

  @Test
  void requestFieldsWithAFixedValueSetAreClosedEnums() {
    assertThat(values(property("KycApplicationRequest.documentType").path("enum")))
        .containsExactly("ID_CARD", "PASSPORT");
    assertThat(values(property("KycApplicationRequest.verificationLevel").path("enum")))
        .containsExactly("BASIC", "FULL");
    for (String schema : List.of("ResendOtpRequest", "VerifyOtpRequest")) {
      assertThat(values(property(schema + ".purpose").path("enum")))
          .containsExactly("REGISTRATION", "PASSWORD_RESET", "LOGIN");
    }
    for (String schema : List.of("DepositRequest", "WithdrawalRequest", "CreateTransferRequest")) {
      assertThat(values(property(schema + ".currency").path("enum"))).containsExactly("THB");
    }
    assertThat(
            values(
                parameter("GET /api/v1/admin/kyc/applications", "status")
                    .path("schema")
                    .path("enum")))
        .containsExactly("PENDING_REVIEW", "APPROVED", "REJECTED");
  }

  @Test
  void responseStatusFieldsListTheDomainsValuesWithoutAClosedEnum() {
    List<String> wallet = names(WalletStatus.values());
    List<String> transfer = names(TransferStatus.values());
    List<String> kyc = names(KycStatus.values());
    List<String> kycOrNone = Stream.concat(Stream.of("NONE"), kyc.stream()).toList();
    List<String> submitted = kyc.stream().filter(s -> !s.equals("DRAFT")).toList();
    List<String> posted = List.of("POSTED");
    Map<String, List<String>> expected = new TreeMap<>();
    for (String field :
        List.of(
            "WalletResponse.status",
            "WalletStatusResponse.status",
            "CustomerWalletStatusResponse.status",
            "CustomerWalletSummary.status")) {
      expected.put(field, wallet);
    }
    for (String field :
        List.of(
            "TransferResponse.status",
            "TransferStatusResponse.status",
            "InvestigationTransfer.status")) {
      expected.put(field, transfer);
    }
    expected.put(
        "TransferReviewDetailResponse.status",
        List.of("PENDING_REVIEW", "COMPLETED", "REJECTED", "CANCELLED", "EXPIRED"));
    for (String schema :
        List.of(
            "MoneyMovementResponse",
            "MoneyMovementDetailResponse",
            "TransactionResponse",
            "TransferResponse",
            "TransferStatusResponse",
            "TransferReviewDetailResponse")) {
      expected.put(schema + ".ledgerStatus", posted);
    }
    expected.put("MoneyMovementResponse.status", List.of("COMPLETED"));
    expected.put("MoneyMovementDetailResponse.status", List.of("COMPLETED"));
    expected.put("KycApplicationResponse.status", kyc);
    expected.put("KycReviewDetailResponse.status", submitted);
    expected.put("KycReviewSummaryResponse.status", submitted);
    expected.put("KycStatusResponse.status", kycOrNone);
    expected.put("CustomerSummaryResponse.kycStatus", kycOrNone);
    expected.put(
        "CustomerSummaryResponse.accountStatus",
        names(UserStatus.values()).stream()
            .filter(s -> !s.equals(UserStatus.PENDING_VERIFICATION.name()))
            .toList());
    expected.put("RegisterResponse.status", List.of(UserStatus.PENDING_VERIFICATION.name()));
    expected.put("Investigation.status", List.of("OPEN", "CLOSED"));
    expected.put("InvestigationSummaryResponse.status", List.of("OPEN", "CLOSED"));

    Set<String> statusFields = new HashSet<>();
    for (String schema : schemas.propertyNames()) {
      for (String name : schemas.path(schema).path("properties").propertyNames()) {
        if (name.toLowerCase(Locale.ROOT).endsWith("status") && !schema.endsWith("Request")) {
          statusFields.add(schema + "." + name);
        }
      }
    }
    assertThat(expected.keySet()).containsExactlyInAnyOrderElementsOf(statusFields);
    expected.forEach(
        (field, values) -> {
          JsonNode property = property(field);
          assertThat(property.has("enum")).as(field).isFalse();
          assertThat(property.path("description").asString())
              .as(field)
              .contains(
                  "Known values: "
                      + String.join(", ", values.stream().map(v -> "`" + v + "`").toList())
                      + ". "
                      + ContractSchemas.KNOWN_VALUES_NOTE);
        });
  }

  // Operations, headers and errors (P19-Q3, P19-Q5; D-22, D-27, D-28) -------------------------

  @Test
  void everyOperationDeclaresTheCorrelationIdAndTheBodyLimit() {
    Map<String, JsonNode> operations = operations();
    assertThat(operations).hasSize(50);
    operations.forEach(
        (key, operation) -> {
          assertThat(operation.path("responses").has("413")).as(key).isTrue();
          assertThat(operation.path("parameters").findValuesAsString("$ref"))
              .as(key)
              .contains("#/components/parameters/X-Correlation-Id");
          for (String status : operation.path("responses").propertyNames()) {
            assertThat(
                    operation
                        .path("responses")
                        .path(status)
                        .path("headers")
                        .path("X-Correlation-Id")
                        .path("$ref")
                        .asString())
                .as(key + " " + status)
                .isEqualTo("#/components/headers/X-Correlation-Id");
          }
        });
    // Any value is accepted (an invalid one is replaced), so the parameter has no pattern; the
    // rule that decides whether it is kept is in the text.
    JsonNode correlation = document.path("components").path("parameters").path("X-Correlation-Id");
    assertThat(correlation.path("schema").has("pattern")).isFalse();
    assertThat(correlation.path("description").asString())
        .contains("1-64 characters", "replaced by a new UUID, never refused");
    for (String kept : List.of("a", "A.b_c-9", "x".repeat(64))) {
      assertThat(com.portfolio.wallet.common.correlation.CorrelationId.isValid(kept)).isTrue();
    }
    for (String replaced : List.of("", "x".repeat(65), "a b", "a/b")) {
      assertThat(com.portfolio.wallet.common.correlation.CorrelationId.isValid(replaced)).isFalse();
    }
  }

  @Test
  void theCookieAndItsCsrfHeadersAreDeclaredWhereTheyApply() {
    Map<String, String> cookies = new TreeMap<>();
    Set<String> csrf = new HashSet<>();
    operations()
        .forEach(
            (key, operation) -> {
              operation
                  .path("responses")
                  .properties()
                  .forEach(
                      response -> {
                        JsonNode cookie = response.getValue().path("headers").path("Set-Cookie");
                        if (!cookie.isMissingNode()) {
                          cookies.put(
                              key + " " + response.getKey(), cookie.path("description").asString());
                        }
                      });
              for (JsonNode parameter : operation.path("parameters")) {
                String name = parameter.path("name").asString();
                if (name.equals("X-Requested-With") || name.equals("Origin")) {
                  assertThat(parameter.path("required").asBoolean()).as(key + " " + name).isTrue();
                  if (name.equals("X-Requested-With")) {
                    // CookieEndpointCsrfFilter refuses a blank value.
                    assertThat(parameter.path("schema").path("minLength").asInt()).isEqualTo(1);
                    assertThat(parameter.path("description").asString()).contains("non-blank");
                  }
                  csrf.add(key + " " + name);
                }
              }
            });
    assertThat(cookies)
        .containsOnlyKeys(
            "POST /api/v1/auth/login 200",
            "POST /api/v1/auth/refresh 200",
            "POST /api/v1/auth/logout 204",
            "POST /api/v1/auth/change-password 200");
    assertThat(cookies.get("POST /api/v1/auth/login 200"))
        .contains("refresh_token=", "HttpOnly", "Secure", "SameSite=Strict", "Path=/api/v1/auth");
    for (String cleared :
        List.of("POST /api/v1/auth/logout 204", "POST /api/v1/auth/change-password 200")) {
      assertThat(cookies.get(cleared))
          .contains(
              "refresh_token=;",
              "Max-Age=0",
              "Expires=Thu, 01 Jan 1970",
              "Secure",
              "HttpOnly",
              "SameSite=Strict");
    }
    assertThat(csrf)
        .containsExactlyInAnyOrder(
            "POST /api/v1/auth/refresh X-Requested-With",
            "POST /api/v1/auth/refresh Origin",
            "POST /api/v1/auth/logout X-Requested-With",
            "POST /api/v1/auth/logout Origin");
  }

  @Test
  void eachErrorCodeHasOneLineAndNoConfigurationValueIsWrittenOut() {
    operations()
        .forEach(
            (key, operation) ->
                operation
                    .path("responses")
                    .properties()
                    .forEach(
                        response -> {
                          List<String> codes =
                              Arrays.stream(
                                      response
                                          .getValue()
                                          .path("description")
                                          .asString()
                                          .split("\n"))
                                  .filter(line -> line.startsWith("`"))
                                  .map(line -> line.substring(0, line.indexOf('`', 1) + 1))
                                  .toList();
                          assertThat(codes)
                              .as(key + " " + response.getKey())
                              .doesNotHaveDuplicates();
                        }));
    assertThat(document.toString()).doesNotContain("MiB", "per minute", "10 per");
  }

  @Test
  void theTagsAndTheServerAreDescribed() {
    JsonNode admin = null;
    for (JsonNode tag : document.path("tags")) {
      if (tag.path("name").asString().equals("Admin")) {
        admin = tag;
      }
    }
    assertThat(admin).isNotNull();
    assertThat(admin.path("description").asString())
        .contains("investigations", "customer search", "audit log", "dashboard");
    assertThat(document.path("servers")).hasSize(1);
    assertThat(document.path("servers").get(0).path("url").asString()).isEqualTo("/");
  }

  // Helpers -----------------------------------------------------------------------------------

  /** Request body records by simple name, the name springdoc gives their schema. */
  private Map<String, Class<?>> requestRecords() {
    Map<String, Class<?>> records = new TreeMap<>();
    for (HandlerMethod method : handlers.getHandlerMethods().values()) {
      for (MethodParameter parameter : method.getMethodParameters()) {
        Class<?> type = parameter.getParameterType();
        if (parameter.hasParameterAnnotation(RequestBody.class) && type.isRecord()) {
          records.put(type.getSimpleName(), type);
        }
      }
    }
    return records;
  }

  /**
   * "Schema.field" → its {@code @Pattern} regexes in declaration order, for every request field.
   */
  private Map<String, List<String>> javaPatterns() {
    Map<String, List<String>> patterns = new TreeMap<>();
    requestRecords()
        .forEach(
            (name, type) -> {
              for (RecordComponent component : type.getRecordComponents()) {
                Pattern[] declared = field(type, component).getAnnotationsByType(Pattern.class);
                if (declared.length > 0) {
                  patterns.put(
                      name + "." + component.getName(),
                      Arrays.stream(declared).map(Pattern::regexp).toList());
                }
              }
            });
    return patterns;
  }

  private static java.lang.reflect.Field field(Class<?> type, RecordComponent component) {
    try {
      return type.getDeclaredField(component.getName());
    } catch (NoSuchFieldException e) {
      throw new IllegalStateException(e);
    }
  }

  private JsonNode property(String field) {
    String[] parts = field.split("\\.");
    JsonNode property = schemas.path(parts[0]).path("properties").path(parts[1]);
    assertThat(property.isMissingNode()).as(field).isFalse();
    return property;
  }

  private JsonNode parameter(String operation, String name) {
    for (JsonNode parameter : operations().get(operation).path("parameters")) {
      if (parameter.path("name").asString().equals(name)) {
        return parameter;
      }
    }
    throw new AssertionError(operation + " has no parameter " + name);
  }

  private Map<String, JsonNode> operations() {
    Map<String, JsonNode> operations = new TreeMap<>();
    for (Map.Entry<String, JsonNode> path : document.path("paths").properties()) {
      for (Map.Entry<String, JsonNode> operation : path.getValue().properties()) {
        operations.put(
            operation.getKey().toUpperCase(Locale.ROOT) + " " + path.getKey(),
            operation.getValue());
      }
    }
    return operations;
  }

  private static void collectPatterns(JsonNode node, List<String> patterns) {
    if (node.isObject()) {
      for (Map.Entry<String, JsonNode> field : node.properties()) {
        if (field.getKey().equals("pattern") && field.getValue().isString()) {
          patterns.add(field.getValue().asString());
        } else {
          collectPatterns(field.getValue(), patterns);
        }
      }
    } else if (node.isArray()) {
      node.forEach(element -> collectPatterns(element, patterns));
    }
  }

  private static List<String> values(JsonNode array) {
    List<String> values = new ArrayList<>();
    array.forEach(value -> values.add(value.asString()));
    return values;
  }

  private static List<String> names(Enum<?>[] values) {
    return Arrays.stream(values).map(Enum::name).toList();
  }
}
