package com.parkpulse.common;

/** The request is valid but clashes with the current state (e.g. the space is no longer free); 409. */
public class ConflictException extends RuntimeException {

    public ConflictException(String message) {
        super(message);
    }
}
