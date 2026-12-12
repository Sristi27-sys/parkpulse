package com.parkpulse.common;

/** Thrown when a requested resource id does not exist; mapped to 404 Not Found. */
public class NotFoundException extends RuntimeException {

    public NotFoundException(String resource, Object id) {
        super(resource + " " + id + " was not found");
    }
}
