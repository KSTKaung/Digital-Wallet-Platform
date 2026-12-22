package com.portfolio.wallet.admin.application;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/** Binds {@link ReconciliationProperties} and {@link CustomerSearchProperties}. */
@Configuration
@EnableConfigurationProperties({ReconciliationProperties.class, CustomerSearchProperties.class})
class AdminConfiguration {}
