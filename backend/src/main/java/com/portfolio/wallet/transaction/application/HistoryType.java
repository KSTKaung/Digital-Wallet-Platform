package com.portfolio.wallet.transaction.application;

/**
 * The {@code type} of a history item, and the values of the {@code type} filter (documentations/02
 * §2.4 "MVP history"; doc 06 MVP-ADR-11; doc 08 §4R P17-Q2).
 */
public enum HistoryType {
  DEPOSIT,
  WITHDRAWAL,
  TRANSFER_IN,
  TRANSFER_OUT
}
