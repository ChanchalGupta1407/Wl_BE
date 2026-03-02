const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
const WIFI_SECRET = process.env.WIFI_SECRET || 'default_test_secret_32_bytes_long_!!!';
const SECRET = crypto.createHash('sha256').update(WIFI_SECRET).digest(); // 32 bytes key

// Encrypt
exports.encryptWifi = (text) => {
  if (!text) return '';

  const iv = crypto.randomBytes(16);

  const cipher = crypto.createCipheriv(ALGORITHM, SECRET, iv);

  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  return iv.toString('hex') + ':' + encrypted;
};

// Decrypt
exports.decryptWifi = (encryptedText) => {
  try {
    if (!encryptedText) return '';

    const parts = encryptedText.split(':');
    if (parts.length !== 2) return '';

    const iv = Buffer.from(parts[0], 'hex');
    const encrypted = parts[1];

    const decipher = crypto.createDecipheriv(ALGORITHM, SECRET, iv);

    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (err) {
    console.error('WiFi decrypt failed:', err.message);
    return '[DECRYPT_ERROR]';
  }
};
