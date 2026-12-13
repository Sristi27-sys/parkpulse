package com.parkpulse.push;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.net.URI;
import java.security.KeyPair;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.time.Clock;
import java.time.Duration;
import java.util.Date;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * The server's VAPID identity (RFC 8292): a P-256 key pair that browsers bind each subscription to,
 * and that signs a short-lived JWT on every delivery so the push service knows the sender.
 *
 * <p>Created on first start and kept in the database, so restarts and redeploys keep every existing
 * subscription working, and there is no secret to configure. {@code on conflict do nothing} makes two
 * instances starting together agree on one key.
 */
@Component
public class VapidKeys {

    private static final Logger log = LoggerFactory.getLogger(VapidKeys.class);
    private static final Duration TOKEN_TTL = Duration.ofHours(12);

    private final ECPrivateKey privateKey;
    private final String publicKey;
    private final String subject;
    private final Clock clock;

    public VapidKeys(JdbcClient jdbc, PushProperties properties, Clock clock) {
        this.subject = properties.subject();
        this.clock = clock;
        KeyPair generated = WebPushCrypto.newKeyPair();
        int created = jdbc.sql("""
                insert into push_vapid_key (id, public_key, private_key, created_at)
                values (1, :pub, :priv, now()) on conflict (id) do nothing""")
                .param("pub", WebPushCrypto.base64Url(WebPushCrypto.encodePoint((ECPublicKey) generated.getPublic())))
                .param("priv", WebPushCrypto.base64Url(WebPushCrypto.encodePrivate((ECPrivateKey) generated.getPrivate())))
                .update();
        if (created > 0) {
            log.info("Created the Web Push (VAPID) key pair");
        }
        record Stored(String publicKey, String privateKey) {
        }
        Stored stored = jdbc.sql("select public_key, private_key from push_vapid_key where id = 1")
                .query(Stored.class)
                .single();
        this.publicKey = stored.publicKey();
        this.privateKey = WebPushCrypto.decodePrivate(WebPushCrypto.fromBase64Url(stored.privateKey()));
    }

    /** The application server key the browser subscribes with (uncompressed point, base64url). */
    public String publicKey() {
        return publicKey;
    }

    /** The {@code Authorization} header for a delivery to {@code endpoint}: {@code vapid t=<jwt>, k=<key>}. */
    String authorization(URI endpoint) {
        String audience = endpoint.getScheme() + "://" + endpoint.getRawAuthority();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .audience(audience)
                .expirationTime(Date.from(clock.instant().plus(TOKEN_TTL)))
                .subject(subject)
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.ES256).type(JOSEObjectType.JWT).build(), claims);
        try {
            jwt.sign(new ECDSASigner(privateKey));
        } catch (JOSEException ex) {
            throw new IllegalStateException("could not sign the VAPID token", ex);
        }
        return "vapid t=" + jwt.serialize() + ", k=" + publicKey;
    }
}
