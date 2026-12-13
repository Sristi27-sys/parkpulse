package com.parkpulse.pass;

import com.parkpulse.billing.PaymentMethod;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.YearMonth;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Monthly passes ({@code monthly_pass}) and each garage's pass price ({@code pass_price}). */
@Repository
public class PassRepository {

    private static final String SELECT = """
            select p.id, p.pass_number, p.garage_id, g.name, p.plate, p.month, p.price_paise,
                   p.payment_method, p.paid_at
            from monthly_pass p join garage g on g.id = p.garage_id
            """;

    private final JdbcClient jdbc;

    public PassRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Integer> price(long garageId) {
        return jdbc.sql("select price_paise from pass_price where garage_id = ?").param(garageId)
                .query(Integer.class).optional();
    }

    public void setPrice(long garageId, int pricePaise) {
        jdbc.sql("""
                        insert into pass_price (garage_id, price_paise) values (?, ?)
                        on conflict (garage_id) do update set price_paise = excluded.price_paise""")
                .params(garageId, pricePaise)
                .update();
    }

    public List<MonthlyPass> forUser(long userId) {
        return jdbc.sql(SELECT + " where p.user_id = ? order by p.month desc, p.id desc")
                .param(userId).query(PassRepository::map).list();
    }

    /** The pass that covers this car at this garage in this month, if one was bought. */
    public Optional<MonthlyPass> covering(long garageId, String plate, YearMonth month) {
        return jdbc.sql(SELECT + " where p.garage_id = ? and p.plate = ? and p.month = ?")
                .params(garageId, plate, Date.valueOf(month.atDay(1)))
                .query(PassRepository::map).optional();
    }

    public boolean exists(long garageId, String plate, YearMonth month) {
        return covering(garageId, plate, month).isPresent();
    }

    /** Inserts a paid pass and gives it its number, "PASS-yyyyMM-000042". */
    public MonthlyPass insert(long garageId, long userId, String plate, YearMonth month, int pricePaise,
            PaymentMethod method, Instant paidAt) {
        long id = jdbc.sql("select nextval(pg_get_serial_sequence('monthly_pass', 'id'))").query(Long.class).single();
        String number = String.format("PASS-%d%02d-%06d", month.getYear(), month.getMonthValue(), id);
        jdbc.sql("""
                        insert into monthly_pass (id, pass_number, garage_id, user_id, plate, month, price_paise,
                                                  payment_method, paid_at)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?)""")
                .params(id, number, garageId, userId, plate, Date.valueOf(month.atDay(1)), pricePaise, method.name(),
                        Timestamp.from(paidAt))
                .update();
        return jdbc.sql(SELECT + " where p.id = ?").param(id).query(PassRepository::map).single();
    }

    private static MonthlyPass map(ResultSet rs, int n) throws SQLException {
        return new MonthlyPass(rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getString(4), rs.getString(5),
                YearMonth.from(rs.getDate(6).toLocalDate()).toString(), rs.getInt(7),
                PaymentMethod.valueOf(rs.getString(8)), rs.getTimestamp(9).toInstant());
    }
}
