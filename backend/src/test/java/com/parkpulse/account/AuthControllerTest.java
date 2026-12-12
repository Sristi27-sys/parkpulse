package com.parkpulse.account;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.parkpulse.account.AuthDtos.AuthResponse;
import com.parkpulse.account.AuthDtos.UserResponse;
import com.parkpulse.common.ConflictException;
import com.parkpulse.security.SecurityConfig;
import java.time.Instant;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@Import(SecurityConfig.class)
@WebMvcTest(AuthController.class)
class AuthControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private AuthService authService;

    private static final AuthResponse SIGNED_IN = new AuthResponse("token-123",
            Instant.parse("2026-12-12T22:00:00Z"),
            new UserResponse(42L, "asha@example.com", "Asha", UserRole.USER));

    @Test
    void registers() throws Exception {
        when(authService.register(any())).thenReturn(SIGNED_IN);

        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "Asha@Example.com", "password": "correct horse", "displayName": "Asha"}"""))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").value("token-123"))
                .andExpect(jsonPath("$.user.role").value("USER"));
    }

    @Test
    void rejectsAnInvalidSignUp() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "not-an-email", "password": "short", "displayName": ""}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field",
                        Matchers.containsInAnyOrder("email", "password", "displayName")));
        verifyNoInteractions(authService);
    }

    @Test
    void aTakenEmailIsA409() throws Exception {
        when(authService.register(any())).thenThrow(new ConflictException("An account with this email already exists."));

        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "asha@example.com", "password": "correct horse", "displayName": "Asha"}"""))
                .andExpect(status().isConflict());
    }

    @Test
    void aWrongPasswordIsA401Problem() throws Exception {
        when(authService.login(any())).thenThrow(new BadCredentialsException("Email or password is incorrect."));

        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "asha@example.com", "password": "wrong"}"""))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Email or password is incorrect."));
    }

    @Test
    void meNeedsAToken() throws Exception {
        mvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Sign in to do this."));
    }
}
