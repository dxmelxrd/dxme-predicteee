const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

// Générer des codes d'accès aléatoires
function generateRandomCode(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  // Format: XXXX-XXXX-XXXX
  return code.match(/.{1,4}/g).join('-');
}

// Générer plusieurs codes d'accès
function generateAccessCodes(dbRef, count, validityMinutes) {
  const codes = [];
  const expiresAt = new Date(Date.now() + validityMinutes * 60 * 1000).toISOString();

  for (let i = 0; i < count; i++) {
    const code = generateRandomCode();
    const hashedCode = bcrypt.hashSync(code, 10);

    // Insérer dans la base de données
    const result = dbRef.prepare(`
      INSERT INTO access_codes (code, hashed_code, expires_at)
      VALUES (?, ?, ?)
    `).run(code, hashedCode, expiresAt);

    codes.push({
      id: result.lastInsertRowid,
      code: code,
      expiresAt: expiresAt
    });
  }

  return codes;
}

// Enregistrer une tentative échouée
function recordFailedAttempt(dbRef, ipAddress) {
  const existing = dbRef.prepare(`
    SELECT * FROM failed_attempts WHERE ip_address = ?
  `).get(ipAddress);

  if (existing) {
    const newCount = (existing.attempt_count || 0) + 1;
    const blockedUntil = newCount >= 3 
      ? new Date(Date.now() + 30 * 60 * 1000).toISOString() // 30 minutes de blocage
      : null;

    dbRef.prepare(`
      UPDATE failed_attempts 
      SET attempt_count = ?, last_attempt = datetime('now'), blocked_until = ?
      WHERE ip_address = ?
    `).run(newCount, blockedUntil, ipAddress);
  } else {
    dbRef.prepare(`
      INSERT INTO failed_attempts (ip_address, attempt_count, last_attempt)
      VALUES (?, 1, datetime('now'))
    `).run(ipAddress);
  }
}

// Nettoyer les anciennes tentatives
function cleanupFailedAttempts(dbRef) {
  dbRef.prepare(`
    DELETE FROM failed_attempts 
    WHERE last_attempt < datetime('now', '-1 hour')
  `).run();
}

// Vérifier si une IP est bloquée
function isIPBlocked(dbRef, ipAddress) {
  const blocked = dbRef.prepare(`
    SELECT * FROM failed_attempts 
    WHERE ip_address = ? 
    AND attempt_count >= 3 
    AND blocked_until > datetime('now')
  `).get(ipAddress);

  return !!blocked;
}

module.exports = {
  generateRandomCode,
  generateAccessCodes,
  recordFailedAttempt,
  cleanupFailedAttempts,
  isIPBlocked
};
