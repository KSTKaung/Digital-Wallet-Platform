package com.portfolio.wallet.common.web;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Spring MVC settings of the API (doc 08 §4O). */
@Configuration(proxyBeanMethods = false)
class ApiWebConfig implements WebMvcConfigurer {

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(new JsonAcceptInterceptor()).addPathPatterns("/api/**");
  }
}
