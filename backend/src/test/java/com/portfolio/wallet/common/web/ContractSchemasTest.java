package com.portfolio.wallet.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import jakarta.validation.constraints.Pattern;
import org.junit.jupiter.api.Test;

/** What {@link ContractSchemas} refuses to publish (documentations/08 §4T, P19-Q2). */
class ContractSchemasTest {

  record Sample(
      @Pattern(regexp = "[a-z]+") String plain,
      @Pattern(regexp = "[a-z]+", flags = Pattern.Flag.CASE_INSENSITIVE) String flagged) {}

  private static Pattern pattern(String component) throws NoSuchFieldException {
    return Sample.class.getDeclaredField(component).getAnnotation(Pattern.class);
  }

  @Test
  void aPatternWithoutFlagsIsPublishedAsWritten() throws Exception {
    assertThat(ContractSchemas.regexp(pattern("plain"))).isEqualTo("[a-z]+");
  }

  @Test
  void aPatternWithFlagsIsRefusedRatherThanPublishedWithoutThem() throws Exception {
    Pattern flagged = pattern("flagged");
    assertThatIllegalArgumentException()
        .isThrownBy(() -> ContractSchemas.regexp(flagged))
        .withMessageContaining("flags");
  }
}
