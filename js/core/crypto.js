// Verschlüsselung (AES-256-GCM, im Browser eingebaut – Web Crypto API)
//
// Das Passwort wird NIE gespeichert. Aus Passwort + Salt wird mit PBKDF2
// ein Schlüssel abgeleitet. Ein falsches Passwort führt beim Entschlüsseln
// zu einem Fehler (GCM-Prüfsumme passt nicht).

const CRYPTO_ITERATIONS = 310000;
const CRYPTO_CHECK_TEXT = 'dienstplaner-ok';

function bytesToBase64(bytes) {
    let s = '';
    const b = new Uint8Array(bytes);
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
}
function base64ToBytes(b64) {
    const s = atob(b64);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
}

function newSalt() {
    return bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
}

async function deriveKey(password, saltB64, iterations = CRYPTO_ITERATIONS) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: base64ToBytes(saltB64), iterations, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

// Ergebnis: "iv:daten" (beides Base64)
async function encryptText(key, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
    return bytesToBase64(iv) + ':' + bytesToBase64(ct);
}

async function decryptText(key, payload) {
    const [ivB64, ctB64] = String(payload).split(':');
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(ivB64) }, key, base64ToBytes(ctB64));
    return new TextDecoder().decode(pt);
}
