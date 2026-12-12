package com.parkpulse.common;

/** The caller is known but may not touch this resource: 403. */
public class ForbiddenException extends RuntimeException {

    public ForbiddenException(String message) {
        super(message);
    }
}
