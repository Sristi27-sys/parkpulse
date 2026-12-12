package com.parkpulse.garage;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;

/**
 * A single parking space. Position and size are in map units on its level.
 *
 * <p>{@code version} is an optimistic lock: two transactions that read the same version and both
 * try to change the status cannot both commit.
 */
@Entity
@Table(name = "space")
public class Space {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "level_id", nullable = false)
    private Level level;

    @Column(nullable = false, unique = true, length = 20)
    private String code;

    @Column(nullable = false)
    private int x;

    @Column(nullable = false)
    private int y;

    @Column(nullable = false)
    private int w;

    @Column(nullable = false)
    private int h;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private SpaceStatus status = SpaceStatus.FREE;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private SpaceType type = SpaceType.STANDARD;

    @Column(name = "status_changed_at", nullable = false)
    private Instant statusChangedAt = Instant.now();

    @Version
    @Column(nullable = false)
    private Long version;

    protected Space() {
    }

    public Space(Level level, String code, int x, int y, int w, int h, SpaceType type) {
        this.level = level;
        this.code = code;
        this.x = x;
        this.y = y;
        this.w = w;
        this.h = h;
        this.type = type;
    }

    /** Sets a new status and records when it changed. Business rules live in the services. */
    public void changeStatus(SpaceStatus newStatus, Instant at) {
        this.status = newStatus;
        this.statusChangedAt = at;
    }

    public Long getId() {
        return id;
    }

    public Level getLevel() {
        return level;
    }

    /** Level id without initialising the lazy {@link Level} proxy. */
    public Long getLevelId() {
        return level.getId();
    }

    public String getCode() {
        return code;
    }

    public int getX() {
        return x;
    }

    public int getY() {
        return y;
    }

    public int getW() {
        return w;
    }

    public int getH() {
        return h;
    }

    public SpaceStatus getStatus() {
        return status;
    }

    public SpaceType getType() {
        return type;
    }

    public Instant getStatusChangedAt() {
        return statusChangedAt;
    }

    public Long getVersion() {
        return version;
    }
}
