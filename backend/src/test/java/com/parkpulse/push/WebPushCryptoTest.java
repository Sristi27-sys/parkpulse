package com.parkpulse.push;

import static com.parkpulse.push.WebPushCrypto.base64Url;
import static com.parkpulse.push.WebPushCrypto.fromBase64Url;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.PrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

class WebPushCryptoTest {

    /** RFC 8291 appendix A: the worked example, byte for byte. */
    @Test
    void matchesTheRfc8291Example() {
        KeyPair server = new KeyPair(
                WebPushCrypto.decodePoint(fromBase64Url(
                        "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8")),
                WebPushCrypto.decodePrivate(fromBase64Url("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")));
        byte[] message = WebPushCrypto.encrypt(
                "When I grow up, I want to be a watermelon".getBytes(StandardCharsets.UTF_8),
                fromBase64Url("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
                fromBase64Url("BTBZMqHH6r4Tts7J_aSIgg"),
                server,
                fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw"));

        assertThat(base64Url(message)).isEqualTo("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMo"
                + "ZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBW"
                + "LVWGNWQexSgSxsj_Qulcy4a-fN");
    }

    @Test
    void aBrowserCanDecryptWhatWeSend() throws Exception {
        KeyPair browser = WebPushCrypto.newKeyPair();
        byte[] auth = new byte[16];
        Arrays.fill(auth, (byte) 7);
        byte[] browserPublic = WebPushCrypto.encodePoint((ECPublicKey) browser.getPublic());
        String text = "{\"title\":\"Your hold on L1-B04 ends in 2 minutes\"}";

        byte[] message = WebPushCrypto.encrypt(text.getBytes(StandardCharsets.UTF_8), browserPublic, auth);

        assertThat(decrypt(message, browser.getPrivate(), browserPublic, auth)).isEqualTo(text);
        // A fresh key and salt each time: the same alert never looks the same twice.
        assertThat(WebPushCrypto.encrypt(text.getBytes(StandardCharsets.UTF_8), browserPublic, auth))
                .isNotEqualTo(message);
    }

    @Test
    void rejectsKeysThatAreNotP256Points() {
        byte[] point = WebPushCrypto.encodePoint((ECPublicKey) WebPushCrypto.newKeyPair().getPublic());
        point[64] ^= 1; // nudge Y: off the curve, the classic invalid-curve attack input

        assertThatThrownBy(() -> WebPushCrypto.decodePoint(point)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> WebPushCrypto.decodePoint(new byte[33])).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void readsBase64UrlWithOrWithoutPadding() {
        assertThat(fromBase64Url("BTBZMqHH6r4Tts7J_aSIgg==")).isEqualTo(fromBase64Url("BTBZMqHH6r4Tts7J_aSIgg"));
    }

    @Test
    void refusesMessagesLongerThanOneRecord() {
        byte[] browserPublic = WebPushCrypto.encodePoint((ECPublicKey) WebPushCrypto.newKeyPair().getPublic());
        byte[] tooLong = new byte[WebPushCrypto.MAX_PLAINTEXT + 1];

        assertThatThrownBy(() -> WebPushCrypto.encrypt(tooLong, browserPublic, new byte[16]))
                .isInstanceOf(IllegalArgumentException.class);
    }

    /** What the browser does (RFC 8291 from the receiving side). */
    static String decrypt(byte[] message, PrivateKey browserPrivate, byte[] browserPublic, byte[] auth)
            throws Exception {
        ByteBuffer in = ByteBuffer.wrap(message);
        byte[] salt = new byte[16];
        in.get(salt);
        assertThat(in.getInt()).isEqualTo(WebPushCrypto.RECORD_SIZE);
        byte[] serverPublic = new byte[in.get()];
        in.get(serverPublic);
        byte[] ciphertext = new byte[in.remaining()];
        in.get(ciphertext);

        KeyAgreement ecdh = KeyAgreement.getInstance("ECDH");
        ecdh.init(browserPrivate);
        ecdh.doPhase(WebPushCrypto.decodePoint(serverPublic), true);
        byte[] prkKey = WebPushCrypto.hmac(auth, ecdh.generateSecret());
        byte[] ikm = WebPushCrypto.hkdfExpand(prkKey, WebPushCrypto.concat(
                "WebPush: info".getBytes(StandardCharsets.US_ASCII), new byte[] {0}, browserPublic, serverPublic), 32);
        byte[] prk = WebPushCrypto.hmac(salt, ikm);
        byte[] cek = WebPushCrypto.hkdfExpand(prk, WebPushCrypto.concat(
                "Content-Encoding: aes128gcm".getBytes(StandardCharsets.US_ASCII), new byte[] {0}), 16);
        byte[] nonce = WebPushCrypto.hkdfExpand(prk, WebPushCrypto.concat(
                "Content-Encoding: nonce".getBytes(StandardCharsets.US_ASCII), new byte[] {0}), 12);
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] padded = aes.doFinal(ciphertext);
        int end = padded.length - 1;
        while (padded[end] == 0) {
            end--;
        }
        assertThat(padded[end]).as("last-record delimiter").isEqualTo((byte) 2);
        return new String(padded, 0, end, StandardCharsets.UTF_8);
    }
}
