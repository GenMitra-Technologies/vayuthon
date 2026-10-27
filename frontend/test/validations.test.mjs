import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  sanitizePhone,
  sanitizeEmail,
  validateIndianPhone,
  validateEmail,
  validateFullName,
  validateTeamName,
  validateProblemTitle,
  validateSquadRoster,
  INDIAN_PHONE_REGEX,
  EMAIL_REGEX,
} from '../src/utils/validations.ts';

describe('VAYUTHON Reusable Form Validations', () => {
  describe('sanitizePhone', () => {
    it('strips non-digits, alphabets, and spaces', () => {
      assert.equal(sanitizePhone('98765-43210'), '9876543210');
      assert.equal(sanitizePhone('987 654 3210'), '9876543210');
      assert.equal(sanitizePhone('98765abc43210'), '9876543210');
    });

    it('normalizes +91 country code prefix', () => {
      assert.equal(sanitizePhone('+919876543210'), '9876543210');
      assert.equal(sanitizePhone('919876543210'), '9876543210');
    });

    it('normalizes leading 0', () => {
      assert.equal(sanitizePhone('09876543210'), '9876543210');
    });

    it('caps phone at 10 digits', () => {
      assert.equal(sanitizePhone('987654321012345'), '9876543210');
    });

    it('handles null and undefined', () => {
      assert.equal(sanitizePhone(null), '');
      assert.equal(sanitizePhone(undefined), '');
      assert.equal(sanitizePhone(''), '');
    });
  });

  describe('sanitizeEmail', () => {
    it('removes spaces and lowercases', () => {
      assert.equal(sanitizeEmail('  Builder123@Gmail.COM  '), 'builder123@gmail.com');
      assert.equal(sanitizeEmail('john . doe 42 @ domain . com'), 'john.doe42@domain.com');
    });
  });

  describe('validateIndianPhone', () => {
    it('accepts valid 10-digit Indian numbers starting with 6, 7, 8, 9', () => {
      assert.equal(validateIndianPhone('9876543210').valid, true);
      assert.equal(validateIndianPhone('8123456789').valid, true);
      assert.equal(validateIndianPhone('7012345678').valid, true);
      assert.equal(validateIndianPhone('6234567890').valid, true);
    });

    it('rejects numbers starting with 0-5', () => {
      const res = validateIndianPhone('5876543210');
      assert.equal(res.valid, false);
      assert.match(res.error, /must start with 6, 7, 8, or 9/);
    });

    it('rejects phone numbers with letters', () => {
      const res = validateIndianPhone('98765abc10');
      assert.equal(res.valid, false);
      assert.match(res.error, /only contain digits/);
    });

    it('rejects phone numbers with length not equal to 10', () => {
      const shortRes = validateIndianPhone('987654');
      assert.equal(shortRes.valid, false);
      assert.match(shortRes.error, /must be exactly 10 digits/);

      const longRes = validateIndianPhone('9876543210999');
      assert.equal(longRes.valid, false);
    });

    it('rejects empty input', () => {
      assert.equal(validateIndianPhone('').valid, false);
    });
  });

  describe('validateEmail (including numbers in email)', () => {
    it('allows numbers in local-part and domain', () => {
      assert.equal(validateEmail('builder123@college.edu').valid, true);
      assert.equal(validateEmail('a1b2c3@domain42.com').valid, true);
      assert.equal(validateEmail('team_2026.hack@vit.ac.in').valid, true);
      assert.equal(validateEmail('coder+test99@gmail.com').valid, true);
    });

    it('rejects invalid emails', () => {
      assert.equal(validateEmail('notanemail').valid, false);
      assert.equal(validateEmail('user@').valid, false);
      assert.equal(validateEmail('@domain.com').valid, false);
      assert.equal(validateEmail('user@domain').valid, false);
      assert.equal(validateEmail('user @ domain.com').valid, false);
    });
  });

  describe('validateFullName', () => {
    it('accepts valid names', () => {
      assert.equal(validateFullName('Praneeth Kumar').valid, true);
      assert.equal(validateFullName('A. R. Rahman').valid, true);
      assert.equal(validateFullName("O'Connor-Smith").valid, true);
    });

    it('rejects short or invalid names', () => {
      assert.equal(validateFullName('').valid, false);
      assert.equal(validateFullName('A').valid, false);
      assert.equal(validateFullName('User123$').valid, false);
    });
  });

  describe('validateTeamName & validateProblemTitle', () => {
    it('validates team name length boundaries (3 - 60 chars)', () => {
      assert.equal(validateTeamName('AI').valid, false);
      assert.equal(validateTeamName('AeroSquad X').valid, true);
      assert.equal(validateTeamName('A'.repeat(61)).valid, false);
    });

    it('validates problem title length boundaries (5 - 250 chars)', () => {
      assert.equal(validateProblemTitle('Tiny').valid, false);
      assert.equal(validateProblemTitle('Autonomous UAV Navigation Using Optical Flow').valid, true);
      assert.equal(validateProblemTitle('P'.repeat(251)).valid, false);
    });
  });

  describe('validateSquadRoster (Cross-member duplicate checks)', () => {
    const validCaptain = {
      name: 'Captain Marvel',
      email: 'captain123@college.edu',
      phone: '9876543210',
      college: 'IIT Madras',
      degree: 'B.Tech / B.E.',
      graduationYear: '2026',
      isCaptain: true,
    };

    const validMember = {
      name: 'Pilot Two',
      email: 'pilot99@college.edu',
      phone: '8765432109',
      college: 'IIT Madras',
      degree: 'B.Tech / B.E.',
      graduationYear: '2026',
      isCaptain: false,
    };

    it('approves a valid squad', () => {
      const res = validateSquadRoster([validCaptain, validMember]);
      assert.equal(res.valid, true);
    });

    it('detects duplicate emails between members', () => {
      const res = validateSquadRoster([
        validCaptain,
        { ...validMember, email: 'captain123@college.edu' },
      ]);
      assert.equal(res.valid, false);
      assert.match(res.error, /Duplicate email/);
    });

    it('detects duplicate phone numbers between members', () => {
      const res = validateSquadRoster([
        validCaptain,
        { ...validMember, phone: '9876543210' },
      ]);
      assert.equal(res.valid, false);
      assert.match(res.error, /Duplicate phone number/);
    });

    it('fails when member details are missing', () => {
      const res = validateSquadRoster([
        validCaptain,
        { ...validMember, college: '' },
      ]);
      assert.equal(res.valid, false);
      assert.match(res.error, /College \/ Institution/);
    });
  });
});
