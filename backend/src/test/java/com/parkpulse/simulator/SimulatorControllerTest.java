package com.parkpulse.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import com.parkpulse.admin.AdminActivityLog;
import com.parkpulse.security.SecurityConfig;

@Import(SecurityConfig.class)
@WebMvcTest(SimulatorController.class)
class SimulatorControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private SimulatorService simulator;

    @MockitoBean
    private AdminActivityLog activity;

    @Test
    void readsSettings() throws Exception {
        when(simulator.settings()).thenReturn(new SimulatorSettings(true, 2.0));

        mvc.perform(get("/api/simulator"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.eventsPerSecond").value(2.0));
    }

    @Test
    void updatesSettings() throws Exception {
        when(simulator.settings()).thenReturn(new SimulatorSettings(true, 2.0));
        when(simulator.update(any())).thenAnswer(inv -> inv.getArgument(0));

        mvc.perform(put("/api/simulator").with(admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"enabled": false, "eventsPerSecond": 5}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false))
                .andExpect(jsonPath("$.eventsPerSecond").value(5.0));
        verify(activity).record(any(), isNull(), eq(AdminActivityLog.Action.SIMULATOR), eq("Simulator: paused"));
    }

    @Test
    void describesAChange() {
        assertThat(SimulatorController.change(new SimulatorSettings(false, 2.0), new SimulatorSettings(true, 2.5)))
                .isEqualTo("resumed at 2.5 events a second");
        assertThat(SimulatorController.change(new SimulatorSettings(true, 2.0), new SimulatorSettings(true, 5.0)))
                .isEqualTo("2 → 5 events a second");
        assertThat(SimulatorController.change(new SimulatorSettings(false, 2.0), new SimulatorSettings(false, 5.0)))
                .isNull();
    }

    @Test
    void rejectsARateOutsideTheAllowedRange() throws Exception {
        mvc.perform(put("/api/simulator").with(admin()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"enabled": true, "eventsPerSecond": 50}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("eventsPerSecond"));
        verifyNoInteractions(simulator);
    }

    @Test
    void changingTheSimulatorNeedsASignIn() throws Exception {
        mvc.perform(put("/api/simulator").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"enabled": false, "eventsPerSecond": 5}"""))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", "Bearer"));
        verifyNoInteractions(simulator);
    }

    @Test
    void changingTheSimulatorNeedsTheAdminRole() throws Exception {
        mvc.perform(put("/api/simulator")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_USER")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"enabled": false, "eventsPerSecond": 5}"""))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("Only an admin can do this."));
        verifyNoInteractions(simulator);
    }

    private static RequestPostProcessor admin() {
        return jwt().jwt(j -> j.subject("1").claim("name", "Admin")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }
}
