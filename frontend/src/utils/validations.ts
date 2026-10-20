/**
 * Reusable Form & Input Validations for VAYUTHON
 * Centralizes regex patterns, input sanitizers, and validation helpers
 * across the Registration Form, Auth Portal, and Squad Management.
 */

// Strict 10-digit Indian Mobile regex: starts with 6, 7, 8, or 9 followed by exactly 9 digits
export const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;

// Comprehensive Email regex supporting numbers, letters, dots, hyphens, and plus signs in local and domain parts
export const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Name regex: supports letters, spaces, dots, hyphens, and apostrophes
export const FULL_NAME_REGEX = /^[a-zA-Z\s.'-]+$/;

/**
 * Sanitizes phone number input:
 * - Strips all non-digit characters (letters, spaces, dashes, parentheses)
 * - Normalizes leading '+91' or '0' for Indian mobile numbers
 * - Caps at 10 digits
 */
export function sanitizePhone(raw?: string | null): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * Sanitizes email address:
 * - Strips all accidental whitespace
 * - Converts to lowercase for consistency
 */
export function sanitizeEmail(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/\s+/g, '').toLowerCase();
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates an Indian 10-digit mobile phone number.
 */
export function validateIndianPhone(phone: string, label = 'Phone Number'): ValidationResult {
  const clean = (phone || '').trim();
  if (!clean) {
    return { valid: false, error: `Please enter a 10-digit ${label}.` };
  }
  if (/\D/.test(clean)) {
    return { valid: false, error: `${label} can only contain digits (no letters or symbols).` };
  }
  if (clean.length !== 10) {
    return {
      valid: false,
      error: `${label} must be exactly 10 digits for Indian mobile numbers (currently ${clean.length} digits).`,
    };
  }
  if (!INDIAN_PHONE_REGEX.test(clean)) {
    return {
      valid: false,
      error: `${label} (${clean}) is invalid. Indian mobile numbers must start with 6, 7, 8, or 9.`,
    };
  }
  return { valid: true };
}

/**
 * Validates an email address, ensuring it permits numbers, letters, and valid characters.
 */
export function validateEmail(email: string, label = 'Email Address'): ValidationResult {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) {
    return { valid: false, error: `Please enter an ${label}.` };
  }
  if (!EMAIL_REGEX.test(clean)) {
    return {
      valid: false,
      error: `"${email}" is not a valid ${label}. Numbers and valid symbols are allowed (e.g. builder123@college.edu).`,
    };
  }
  return { valid: true };
}

/**
 * Validates a person's full name.
 */
export function validateFullName(name: string, label = 'Full Name'): ValidationResult {
  const clean = (name || '').trim();
  if (!clean) {
    return { valid: false, error: `Please enter ${label}.` };
  }
  if (clean.length < 2) {
    return { valid: false, error: `${label} must be at least 2 characters.` };
  }
  if (clean.length > 70) {
    return { valid: false, error: `${label} cannot exceed 70 characters.` };
  }
  if (!FULL_NAME_REGEX.test(clean)) {
    return { valid: false, error: `${label} can only contain letters, spaces, dots, and hyphens.` };
  }
  return { valid: true };
}

/**
 * Validates team/squad name.
 */
export function validateTeamName(name: string): ValidationResult {
  const clean = (name || '').trim();
  if (!clean) {
    return { valid: false, error: 'Please enter your Squad / Team Name.' };
  }
  if (clean.length < 3) {
    return { valid: false, error: 'Squad Name must be at least 3 characters.' };
  }
  if (clean.length > 60) {
    return { valid: false, error: 'Squad Name cannot exceed 60 characters.' };
  }
  return { valid: true };
}

/**
 * Validates problem statement / project title.
 */
export function validateProblemTitle(title: string): ValidationResult {
  const clean = (title || '').trim();
  if (!clean) {
    return { valid: false, error: 'Please enter your Problem Statement or Project Title.' };
  }
  if (clean.length < 5) {
    return { valid: false, error: 'Problem Statement / Project Title must be at least 5 characters.' };
  }
  if (clean.length > 250) {
    return { valid: false, error: 'Problem Statement cannot exceed 250 characters.' };
  }
  return { valid: true };
}

export interface SquadParticipantItem {
  name: string;
  email: string;
  phone: string;
  college: string;
  degree: string;
  isCaptain?: boolean;
}

/**
 * Validates an entire squad roster including:
 * - Individual member fields (name, email, phone, college, degree)
 * - Cross-member duplicate email detection
 * - Cross-member duplicate phone detection
 */
export function validateSquadRoster(participants: SquadParticipantItem[]): ValidationResult {
  if (!participants || participants.length === 0) {
    return { valid: false, error: 'Squad must have at least 1 member (Captain).' };
  }
  if (participants.length > 5) {
    return { valid: false, error: 'Squad cannot exceed 5 members.' };
  }

  const seenEmails: { [email: string]: string } = {};
  const seenPhones: { [phone: string]: string } = {};

  for (let i = 0; i < participants.length; i++) {
    const p = participants[i];
    const role = p.isCaptain ? 'Squad Captain' : `Member #${i + 1}`;

    // 1. Name validation
    const nameRes = validateFullName(p.name, `Full Name for ${role}`);
    if (!nameRes.valid) return nameRes;

    // 2. Email validation (supports numbers)
    const emailRes = validateEmail(p.email, `Email Address for ${role}`);
    if (!emailRes.valid) return emailRes;

    const normalizedEmail = p.email.trim().toLowerCase();
    if (seenEmails[normalizedEmail]) {
      return {
        valid: false,
        error: `Duplicate email "${normalizedEmail}" detected. Both ${seenEmails[normalizedEmail]} and ${role} have the same email address. Each squad member must have a unique email.`,
      };
    }
    seenEmails[normalizedEmail] = role;

    // 3. Indian Phone validation (10 digits, numbers only, starts with 6-9)
    const phoneRes = validateIndianPhone(p.phone, `Phone Number for ${role}`);
    if (!phoneRes.valid) return phoneRes;

    const normalizedPhone = p.phone.trim();
    if (seenPhones[normalizedPhone]) {
      return {
        valid: false,
        error: `Duplicate phone number "${normalizedPhone}" detected. Both ${seenPhones[normalizedPhone]} and ${role} have the same phone number. Each squad member must have a unique phone number.`,
      };
    }
    seenPhones[normalizedPhone] = role;

    // 4. College validation
    const cleanCollege = (p.college || '').trim();
    if (!cleanCollege || cleanCollege.length < 2) {
      return { valid: false, error: `Please enter College / Institution (at least 2 characters) for ${role}.` };
    }

    // 5. Degree Program validation
    const cleanDegree = (p.degree || '').trim();
    if (!cleanDegree || cleanDegree.length < 2) {
      return { valid: false, error: `Please enter Degree Program for ${role}.` };
    }
  }

  return { valid: true };
}
