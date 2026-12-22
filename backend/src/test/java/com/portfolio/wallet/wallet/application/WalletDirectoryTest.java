package com.portfolio.wallet.wallet.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.portfolio.wallet.wallet.persistence.WalletRepository;
import com.portfolio.wallet.wallet.persistence.WalletRow;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * {@link WalletDirectory} (MVP-ADR-29): a wallet in any status by exact number or by customer,
 * masked, without a balance; the lookup's two validation steps (X2).
 */
class WalletDirectoryTest {

  private static final UUID CUSTOMER = UUID.randomUUID();
  private static final String NUMBER = new WalletNumberGenerator().next().value();
  private static final Instant CREATED = Instant.parse("2026-12-01T03:00:00Z");

  private final WalletRepository wallets = mock(WalletRepository.class);
  private final WalletDirectory directory = new WalletDirectory(wallets);

  private static WalletRow row(String status) {
    return new WalletRow(
        UUID.randomUUID(),
        NUMBER,
        CUSTOMER,
        "VERIFIED",
        status,
        "THB",
        new BigDecimal("123.45"),
        BigDecimal.ZERO,
        3,
        CREATED,
        CREATED);
  }

  @ParameterizedTest
  @ValueSource(strings = {"ACTIVE", "FROZEN", "CLOSED"})
  void aWalletInAnyStatusIsFoundByNumberAndMasked(String status) {
    when(wallets.findByWalletNumber(NUMBER)).thenReturn(Optional.of(row(status)));

    WalletSummaryView view = directory.findByNumber(NUMBER).orElseThrow();

    assertThat(view)
        .isEqualTo(
            new WalletSummaryView(
                CUSTOMER, "*******" + NUMBER.substring(7), status, "VERIFIED", CREATED));
  }

  @Test
  void aWrongCheckDigitIsEmptyWithoutAQuery() {
    char last = NUMBER.charAt(10);
    String wrong = NUMBER.substring(0, 10) + (char) ('0' + (last - '0' + 1) % 10);

    assertThat(directory.findByNumber(wrong)).isEmpty();
    verify(wallets, never()).findByWalletNumber(anyString());
  }

  @Test
  void anUnknownNumberIsEmpty() {
    when(wallets.findByWalletNumber(NUMBER)).thenReturn(Optional.empty());

    assertThat(directory.findByNumber(NUMBER)).isEmpty();
  }

  @Test
  void aNumberWithoutTheFormatIsAProgrammingError() {
    assertThat(WalletDirectory.hasValidNumberFormat("1234567890")).isFalse();
    assertThat(WalletDirectory.hasValidNumberFormat(null)).isFalse();
    assertThat(WalletDirectory.hasValidNumberFormat(NUMBER)).isTrue();
    assertThatThrownBy(() -> directory.findByNumber("12345"))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void theCustomersWalletIsFoundOrEmpty() {
    when(wallets.findByCustomer(CUSTOMER)).thenReturn(Optional.of(row("FROZEN")));
    UUID other = UUID.randomUUID();
    when(wallets.findByCustomer(other)).thenReturn(Optional.empty());

    assertThat(directory.findByCustomer(CUSTOMER).orElseThrow().status()).isEqualTo("FROZEN");
    assertThat(directory.findByCustomer(other)).isEmpty();
  }
}
