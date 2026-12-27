package com.portfolio.wallet.wallet.web;

import com.portfolio.wallet.common.web.KnownValues;
import com.portfolio.wallet.wallet.application.WalletStatusView;

/**
 * {@code GET /wallet/status} and the freeze response: {@code ACTIVE}, {@code FROZEN} or {@code
 * CLOSED}.
 */
record WalletStatusResponse(@KnownValues({"ACTIVE", "FROZEN", "CLOSED"}) String status) {

  static WalletStatusResponse from(WalletStatusView view) {
    return new WalletStatusResponse(view.status());
  }
}
