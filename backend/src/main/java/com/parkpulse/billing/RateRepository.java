package com.parkpulse.billing;

import com.parkpulse.garage.SpaceType;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Hourly rates per garage and kind of space ({@code parking_rate}). */
@Repository
public class RateRepository {

    public record Rate(SpaceType spaceType, int paisePerHour) {
    }

    private final JdbcClient jdbc;

    public RateRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Integer> paisePerHour(Long garageId, SpaceType type) {
        return jdbc.sql("select paise_per_hour from parking_rate where garage_id = ? and space_type = ?")
                .params(garageId, type.name())
                .query(Integer.class)
                .optional();
    }

    public List<Rate> forGarage(Long garageId) {
        return jdbc.sql("select space_type, paise_per_hour from parking_rate where garage_id = ? order by space_type")
                .param(garageId)
                .query((rs, n) -> new Rate(SpaceType.valueOf(rs.getString(1)), rs.getInt(2)))
                .list();
    }

    /** Sets a rate (admin); creates it if the garage had none for that kind of space. */
    public void upsert(Long garageId, SpaceType type, int paisePerHour) {
        jdbc.sql("""
                        insert into parking_rate (garage_id, space_type, paise_per_hour) values (?, ?, ?)
                        on conflict (garage_id, space_type) do update set paise_per_hour = excluded.paise_per_hour""")
                .params(garageId, type.name(), paisePerHour)
                .update();
    }
}
