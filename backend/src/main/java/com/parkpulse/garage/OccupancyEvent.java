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
import java.time.Instant;

/** A sensor reading: a car arrived at or left a space. Append-only; analytics replays these. */
@Entity
@Table(name = "occupancy_event")
public class OccupancyEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "space_id", nullable = false)
    private Space space;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 8)
    private OccupancyEventType type;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    protected OccupancyEvent() {
    }

    public OccupancyEvent(Space space, OccupancyEventType type, Instant occurredAt) {
        this.space = space;
        this.type = type;
        this.occurredAt = occurredAt;
    }

    public Long getId() {
        return id;
    }

    public Space getSpace() {
        return space;
    }

    public OccupancyEventType getType() {
        return type;
    }

    public Instant getOccurredAt() {
        return occurredAt;
    }
}
