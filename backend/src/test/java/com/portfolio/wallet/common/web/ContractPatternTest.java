package com.portfolio.wallet.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** The translation of Java regexes into published patterns (documentations/08 §4T, P19-Q2). */
class ContractPatternTest {

  @Test
  void aSinglePatternIsAnchoredAsAWhole() {
    assertThat(ContractPattern.of(List.of("[0-9]{11}"))).isEqualTo("^(?:[0-9]{11})$");
    assertThat(ContractPattern.of(List.of("ID_CARD|PASSPORT"))).isEqualTo("^(?:ID_CARD|PASSPORT)$");
  }

  @Test
  void severalPatternsMustAllMatch() {
    assertThat(ContractPattern.of(List.of("[A-Z]+", "(?s).{0,3}")))
        .isEqualTo("^(?=(?:[A-Z]+)$)(?:[\\s\\S]{0,3})$");
  }

  @Test
  void dotAllBecomesAnyCharacterAndClassesAndPropertiesAreKept() {
    assertThat(ContractPattern.translate("(?s).*[\\p{L}\\p{N}].*"))
        .isEqualTo("[\\s\\S]*[\\p{L}\\p{N}][\\s\\S]*");
    assertThat(ContractPattern.translate("[^\\p{Cc}\\p{Cs}\\p{Cf}]*"))
        .isEqualTo("[^\\p{Cc}\\p{Cs}\\p{Cf}]*");
    assertThat(ContractPattern.translate("\\+[0-9]{8,15}")).isEqualTo("\\+[0-9]{8,15}");
    assertThat(ContractPattern.translate("[.]")).isEqualTo("[.]");
  }

  /** Syntax whose meaning differs between Java and ECMA-262, or that is not translated. */
  @ParameterizedTest
  @ValueSource(
      strings = {
        "a.b",
        "(?i)abc",
        "(?:a)",
        "a*+",
        "^abc$",
        "\\d+",
        "\\s",
        "\\w",
        "\\p{Alpha}",
        "\\p{javaLetter}",
        "[a-z&&[^b]]",
        "[abc",
        "abc\\",
        "\\Qa\\E"
      })
  void anythingElseIsRefused(String java) {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> ContractPattern.of(List.of(java)))
        .withMessageContaining(java);
  }

  @Test
  void anEmptyListIsRefused() {
    assertThatIllegalArgumentException().isThrownBy(() -> ContractPattern.of(List.of()));
  }

  @Test
  void onlyAListOfUpperCaseWordsIsAnEnum() {
    assertThat(ContractPattern.literals("REGISTRATION|PASSWORD_RESET|LOGIN"))
        .contains(List.of("REGISTRATION", "PASSWORD_RESET", "LOGIN"));
    assertThat(ContractPattern.literals("BASIC")).contains(List.of("BASIC"));
    assertThat(ContractPattern.literals("[A-Z]{2}")).isEmpty();
    assertThat(ContractPattern.literals("a|b")).isEmpty();
  }
}
