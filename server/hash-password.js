const crypto = require('crypto');

const SCRYPT_KEYLEN = 64;

function hashPassword(password, saltHex = crypto.randomBytes(16).toString('hex')) {
    const derived = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), SCRYPT_KEYLEN);
    // Use ':' delimiter so Docker Compose / shell .env files never treat '$' as variable interpolation
    return `scrypt:${saltHex}:${derived.toString('hex')}`;
}

function verifyPassword(password, storedHash) {
    if (!password || !storedHash) return false;
    const parts = String(storedHash).trim().split(/[:$]/);
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

    const [, saltHex, expectedHex] = parts;
    if (!/^[0-9a-fA-F]+$/.test(saltHex) || !/^[0-9a-fA-F]+$/.test(expectedHex)) {
        return false;
    }

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expectedBuf.length);
    if (actualBuf.length !== expectedBuf.length) return false;

    return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

if (require.main === module) {
    const input = process.argv[2];
    if (!input) {
        console.error('Usage: node hash-password.js <password>');
        process.exit(1);
    }
    console.log(hashPassword(input));
}

module.exports = { hashPassword, verifyPassword };
