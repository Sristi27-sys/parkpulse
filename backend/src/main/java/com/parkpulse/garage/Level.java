package com.parkpulse.garage;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** One floor of a garage. {@code width} and {@code height} are in map units. */
@Entity
@Table(name = "level")
public class Level {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "garage_id", nullable = false)
    private Garage garage;

    @Column(nullable = false, length = 50)
    private String name;

    @Column(name = "floor_number", nullable = false)
    private int floorNumber;

    @Column(nullable = false)
    private int width;

    @Column(nullable = false)
    private int height;

    protected Level() {
    }

    public Level(Garage garage, String name, int floorNumber, int width, int height) {
        this.garage = garage;
        this.name = name;
        this.floorNumber = floorNumber;
        this.width = width;
        this.height = height;
    }

    public Long getId() {
        return id;
    }

    public Garage getGarage() {
        return garage;
    }

    public String getName() {
        return name;
    }

    public int getFloorNumber() {
        return floorNumber;
    }

    public int getWidth() {
        return width;
    }

    public int getHeight() {
        return height;
    }
}
