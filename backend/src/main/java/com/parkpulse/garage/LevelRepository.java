package com.parkpulse.garage;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LevelRepository extends JpaRepository<Level, Long> {

    List<Level> findByGarageIdOrderByFloorNumber(Long garageId);
}
