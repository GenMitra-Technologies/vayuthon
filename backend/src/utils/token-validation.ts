/**
 * Admin Token Validation Utility
 * Enforces strong entropy requirements for admin API tokens
 *
 * Issue: #4 - Critical Security Fix
 * Created: 2026-11-19
 */

/**
 * Validates admin token meets security requirements
 * @param token - Token to validate
 * @returns True if token is secure, false otherwise
 */
export function validateAdminToken(token: string): boolean {
  // Basic checks
  if (!token || typeof token !== 'string') {
    return false;
  }

  const trimmed = token.trim();

  // Minimum length requirement
  if (trimmed.length < 32) {
    return false;
  }

  // Check for obvious placeholder/test values
  const lower = trimmed.toLowerCase();
  const blockedTerms = [
    'placeholder',
    'changeme',
    'example',
    'test',
    'demo',
    'sample',
    'default',
    'password',
    'admin',
    'secret',
  ];

  if (blockedTerms.some(term => lower.includes(term))) {
    return false;
  }

  // Check entropy: require at least 3 character classes
  const hasLowercase = /[a-z]/.test(trimmed);
  const hasUppercase = /[A-Z]/.test(trimmed);
  const hasDigit = /[0-9]/.test(trimmed);
  const hasSpecial = /[^a-zA-Z0-9]/.test(trimmed);

  const charClasses = [hasLowercase, hasUppercase, hasDigit, hasSpecial].filter(Boolean).length;

  if (charClasses < 3) {
    return false;
  }

  // Check for repetitive patterns (same character repeated > 5 times)
  if (/(.)\1{5,}/.test(trimmed)) {
    return false;
  }

  // Check for sequential patterns (abcdef, 123456, etc.)
  const hasSequentialChars = /(?:abcdef|bcdefg|cdefgh|defghi|efghij|fghijk|ghijkl|hijklm|ijklmn|jklmno|klmnop|lmnopq|mnopqr|nopqrs|opqrst|pqrstu|qrstuv|rstuvw|stuvwx|tuvwxy|uvwxyz)/i.test(lower);
  const hasSequentialNums = /(?:012345|123456|234567|345678|456789|567890)/i.test(trimmed);

  if (hasSequentialChars || hasSequentialNums) {
    return false;
  }

  return true;
}

/**
 * Generates a strong admin token
 * @returns Cryptographically secure random token (base64, 48 bytes = 64 chars)
 */
export function generateAdminToken(): string {
  // Use Web Crypto API for cryptographically secure random bytes
  const array = new Uint8Array(48);
  crypto.getRandomValues(array);

  // Convert to base64
  const base64 = btoa(String.fromCharCode(...array));

  // Make URL-safe and remove padding
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/**
 * Gets validation errors for a token (for diagnostic purposes)
 * @param token - Token to check
 * @returns Array of validation error messages
 */
export function getTokenValidationErrors(token: string): string[] {
  const errors: string[] = [];

  if (!token || typeof token !== 'string') {
    errors.push('Token must be a non-empty string');
    return errors;
  }

  const trimmed = token.trim();

  if (trimmed.length < 32) {
    errors.push(`Token too short (${trimmed.length} chars, minimum 32 required)`);
  }

  const lower = trimmed.toLowerCase();
  const blockedTerms = ['placeholder', 'changeme', 'example', 'test', 'demo', 'sample'];
  const foundBlocked = blockedTerms.filter(term => lower.includes(term));
  if (foundBlocked.length > 0) {
    errors.push(`Token contains blocked terms: ${foundBlocked.join(', ')}`);
  }

  const hasLowercase = /[a-z]/.test(trimmed);
  const hasUppercase = /[A-Z]/.test(trimmed);
  const hasDigit = /[0-9]/.test(trimmed);
  const hasSpecial = /[^a-zA-Z0-9]/.test(trimmed);

  const charClasses = [hasLowercase, hasUppercase, hasDigit, hasSpecial].filter(Boolean).length;
  if (charClasses < 3) {
    const missing: string[] = [];
    if (!hasLowercase) missing.push('lowercase letters');
    if (!hasUppercase) missing.push('uppercase letters');
    if (!hasDigit) missing.push('digits');
    if (!hasSpecial) missing.push('special characters');
    errors.push(`Insufficient character diversity (needs 3+ types, missing: ${missing.join(', ')})`);
  }

  if (/(.)\1{5,}/.test(trimmed)) {
    errors.push('Token contains repetitive patterns (same character 6+ times)');
  }

  return errors;
}

/**
 * Timing-safe string comparison
 * Prevents timing attacks when comparing tokens
 * @param a - First string
 * @param b - Second string
 * @returns True if strings match
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }

  // If lengths differ, still compare to prevent timing leak
  const len = Math.max(a.length, b.length);
  const aPadded = a.padEnd(len, '\0');
  const bPadded = b.padEnd(len, '\0');

  let result = 0;
  for (let i = 0; i < len; i++) {
    result |= aPadded.charCodeAt(i) ^ bPadded.charCodeAt(i);
  }

  // Also check original lengths to prevent length oracle
  result |= a.length ^ b.length;

  return result === 0;
}
