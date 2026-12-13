package com.parkpulse.push;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Message encryption for Web Push (RFC 8291, the {@code aes128gcm} content coding of RFC 8188) and
 * P-256 key helpers, using only the JDK.
 *
 * <p>Each message gets a fresh server key pair and salt. ECDH with the browser's key, mixed with the
 * browser's auth secret through HKDF, gives the AES-GCM key and nonce, so only that browser can read
 * the alert; the push service in between sees ciphertext.
 */
final class WebPushCrypto {

    /** Record size in the header. One record holds the whole message. */
    static final int RECORD_SIZE = 4096;
    /** Plaintext that still fits one record: the record size less the delimiter and the GCM tag. */
    static final int MAX_PLAINTEXT = RECORD_SIZE - 1 - 16;

    private static final int POINT_LENGTH = 65;
    private static final int SALT_LENGTH = 16;
    private static final int AUTH_LENGTH = 16;
    private static final ECParameterSpec P256 = p256();
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_DECODE = Base64.getUrlDecoder();

    private WebPushCrypto() {
    }

    /** Encrypts {@code plaintext} for a browser with key {@code uaPublic} and auth secret {@code authSecret}. */
    static byte[] encrypt(byte[] plaintext, byte[] uaPublic, byte[] authSecret) {
        byte[] salt = new byte[SALT_LENGTH];
        RANDOM.nextBytes(salt);
        return encrypt(plaintext, uaPublic, authSecret, newKeyPair(), salt);
    }

    /** As above with a given server key pair and salt: for the RFC 8291 test vector. */
    static byte[] encrypt(byte[] plaintext, byte[] uaPublic, byte[] authSecret, KeyPair server, byte[] salt) {
        if (plaintext.length > MAX_PLAINTEXT) {
            throw new IllegalArgumentException("push message too long: " + plaintext.length + " bytes");
        }
        if (authSecret.length != AUTH_LENGTH || salt.length != SALT_LENGTH) {
            throw new IllegalArgumentException("auth secret and salt must be 16 bytes");
        }
        try {
            byte[] asPublic = encodePoint((ECPublicKey) server.getPublic());
            KeyAgreement ecdh = KeyAgreement.getInstance("ECDH");
            ecdh.init(server.getPrivate());
            ecdh.doPhase(decodePoint(uaPublic), true);
            byte[] sharedSecret = ecdh.generateSecret();

            // RFC 8291 section 3.4: combine the shared secret with the auth secret...
            byte[] prkKey = hmac(authSecret, sharedSecret);
            byte[] keyInfo = concat(ascii("WebPush: info"), new byte[] {0}, uaPublic, asPublic);
            byte[] ikm = hkdfExpand(prkKey, keyInfo, 32);
            // ...then RFC 8188: the salt gives this message its own key and nonce.
            byte[] prk = hmac(salt, ikm);
            byte[] cek = hkdfExpand(prk, concat(ascii("Content-Encoding: aes128gcm"), new byte[] {0}), 16);
            byte[] nonce = hkdfExpand(prk, concat(ascii("Content-Encoding: nonce"), new byte[] {0}), 12);

            Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
            aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
            // 0x02 marks the last (here the only) record; no padding.
            byte[] ciphertext = aes.doFinal(concat(plaintext, new byte[] {2}));

            ByteBuffer header = ByteBuffer.allocate(SALT_LENGTH + 4 + 1 + POINT_LENGTH);
            header.put(salt).putInt(RECORD_SIZE).put((byte) POINT_LENGTH).put(asPublic);
            return concat(header.array(), ciphertext);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("could not encrypt the push message", ex);
        }
    }

    static KeyPair newKeyPair() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
            generator.initialize(new ECGenParameterSpec("secp256r1"), RANDOM);
            return generator.generateKeyPair();
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("no P-256 support in this JVM", ex);
        }
    }

    /** The uncompressed point {@code 0x04 || X || Y}, as browsers and VAPID expect. */
    static byte[] encodePoint(ECPublicKey key) {
        byte[] out = new byte[POINT_LENGTH];
        out[0] = 4;
        copyUnsigned(key.getW().getAffineX(), out, 1);
        copyUnsigned(key.getW().getAffineY(), out, 33);
        return out;
    }

    /** Reads an uncompressed P-256 point; rejects anything else, including points off the curve. */
    static ECPublicKey decodePoint(byte[] raw) {
        if (raw.length != POINT_LENGTH || raw[0] != 4) {
            throw new IllegalArgumentException("not an uncompressed P-256 point");
        }
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(raw, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(raw, 33, 65));
        if (!onCurve(x, y)) {
            throw new IllegalArgumentException("the point is not on P-256");
        }
        try {
            return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x, y), P256));
        } catch (GeneralSecurityException ex) {
            throw new IllegalArgumentException("not a P-256 public key", ex);
        }
    }

    static byte[] encodePrivate(ECPrivateKey key) {
        byte[] out = new byte[32];
        copyUnsigned(key.getS(), out, 0);
        return out;
    }

    static ECPrivateKey decodePrivate(byte[] raw) {
        try {
            return (ECPrivateKey) KeyFactory.getInstance("EC")
                    .generatePrivate(new ECPrivateKeySpec(new BigInteger(1, raw), P256));
        } catch (GeneralSecurityException ex) {
            throw new IllegalArgumentException("not a P-256 private key", ex);
        }
    }

    static String base64Url(byte[] bytes) {
        return B64.encodeToString(bytes);
    }

    /** Browsers send base64url, some with padding: accept both. */
    static byte[] fromBase64Url(String text) {
        return B64_DECODE.decode(text.replace("=", "").replace('+', '-').replace('/', '_'));
    }

    static byte[] hmac(byte[] key, byte[] data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** HKDF-Expand for at most one block (32 bytes), which is all Web Push needs. */
    static byte[] hkdfExpand(byte[] prk, byte[] info, int length) {
        return Arrays.copyOf(hmac(prk, concat(info, new byte[] {1})), length);
    }

    static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) {
            out.writeBytes(part);
        }
        return out.toByteArray();
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    private static boolean onCurve(BigInteger x, BigInteger y) {
        BigInteger p = ((java.security.spec.ECFieldFp) P256.getCurve().getField()).getP();
        if (x.signum() < 0 || y.signum() < 0 || x.compareTo(p) >= 0 || y.compareTo(p) >= 0) {
            return false;
        }
        BigInteger a = P256.getCurve().getA();
        BigInteger b = P256.getCurve().getB();
        BigInteger left = y.multiply(y).mod(p);
        BigInteger right = x.pow(3).add(a.multiply(x)).add(b).mod(p);
        return left.equals(right);
    }

    private static void copyUnsigned(BigInteger value, byte[] out, int offset) {
        byte[] bytes = value.toByteArray();
        int start = bytes.length > 32 ? bytes.length - 32 : 0; // drop a sign byte
        int length = bytes.length - start;
        System.arraycopy(bytes, start, out, offset + 32 - length, length);
    }

    private static ECParameterSpec p256() {
        try {
            AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
            parameters.init(new ECGenParameterSpec("secp256r1"));
            return parameters.getParameterSpec(ECParameterSpec.class);
        } catch (GeneralSecurityException ex) {
            throw new ExceptionInInitializerError(ex);
        }
    }
}
