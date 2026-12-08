/**
 * hash.js — Bcrypt & Crypto Helpers
 */

import bcrypt from 'bcryptjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Hash a plain-text password.
 * @param {string} password
 * @returns {Promise<string>} prefixed SHA-256 digest
 */
export async function hashPassword(password) {
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

/**
 * Compare a plain-text password against a stored bcrypt hash.
 * @param {string} password
 * @param {string} hash - SHA-256 digest or a legacy bcrypt hash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/**
 * Hash a high-entropy token (such as a refresh token) for storage.
 * A fast SHA-256 digest is sufficient because tokens are generated randomly
 * and cannot be guessed like passwords. Keep legacy bcrypt verification so
 * existing sessions remain valid until they expire or rotate.
 *
 * @param {string} token
 * @returns {Promise<string>} bcrypt hash
 */
export async function hashToken(token) {
  return `sha256:${createHash('sha256').update(token).digest('hex')}`;
}

/**
 * Verify a token against its stored bcrypt hash.
 * @param {string} token
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
export async function verifyToken(token, hash) {
  if (hash?.startsWith('sha256:')) {
    const storedDigest = Buffer.from(hash.slice(7), 'hex');
    const actualDigest = createHash('sha256').update(token).digest();
    return storedDigest.length === actualDigest.length && timingSafeEqual(storedDigest, actualDigest);
  }
  return bcrypt.compare(token, hash);
}
