package com.parkpulse.common;

/** Thrown when a requested resource id does not exist; mapped to 404 Not Found. */
public class NotFoundException extends RuntimeException {

    public NotFoundException(String resource, Object id) {
        super(resource + " " + id + " was not found");
    }

    /** For a 404 that is better explained in words than as "X n was not found". */
    public NotFoundException(String message) {
        super(message);
    }
}
