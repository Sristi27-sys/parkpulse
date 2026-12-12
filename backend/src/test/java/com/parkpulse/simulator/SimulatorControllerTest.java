package com.parkpulse.simulator;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(SimulatorController.class)
class SimulatorControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private SimulatorService simulator;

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
        when(simulator.update(any())).thenAnswer(inv -> inv.getArgument(0));

        mvc.perform(put("/api/simulator").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"enabled": false, "eventsPerSecond": 5}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false))
                .andExpect(jsonPath("$.eventsPerSecond").value(5.0));
    }

    @Test
    void rejectsARateOutsideTheAllowedRange() throws Exception {
        mvc.perform(put("/api/simulator").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"enabled": true, "eventsPerSecond": 50}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("eventsPerSecond"));
        verifyNoInteractions(simulator);
    }
}
