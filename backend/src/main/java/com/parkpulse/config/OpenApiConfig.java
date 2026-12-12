package com.parkpulse.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.ExternalDocumentation;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    OpenAPI parkPulseOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("ParkPulse API")
                        .version("v1")
                        .description("""
                                Real-time smart parking: garages, levels, live space status, reservations \
                                with double-booking protection, and hourly occupancy analytics. Live updates \
                                are pushed over STOMP at `/ws` (topics `/topic/levels/{levelId}/spaces` and \
                                `/topic/garages/{id}/summary`).""")
                        .license(new License().name("MIT").url("https://opensource.org/licenses/MIT")))
                // "Authorize" in Swagger UI takes the token from POST /api/auth/login.
                .components(new Components().addSecuritySchemes("bearer", new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP)
                        .scheme("bearer")
                        .bearerFormat("JWT")))
                .externalDocs(new ExternalDocumentation()
                        .description("Source on GitHub")
                        .url("https://github.com/Sristi27-sys/parkpulse"));
    }
}
