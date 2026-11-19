/**
 * Safe Number Conversion Utility
 * Prevents NaN and Infinity from corrupting calculations and database records
 *
 * Issue: #1 - Critical Security Fix
 * Created: 2026-11-19
 */

/**
 * Safely converts a value to a finite number
 * @param value - Value to convert to number
 * @param defaultValue - Default value if conversion fails (default: 0)
 * @returns Finite number or default value
 */
export function safeNumber(value: any, defaultValue: number = 0): number {
  // Handle null/undefined early
  if (value === null || value === undefined) {
    return defaultValue;
  }

  // Handle string "null" or "undefined"
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '' || trimmed === 'null' || trimmed === 'undefined') {
      return defaultValue;
    }
  }

  // Convert to number
  const num = Number(value);

  // Check if result is finite
  if (!Number.isFinite(num)) {
    return defaultValue;
  }

  return num;
}

/**
 * Safely converts amount to subunits (paise for INR, cents for USD)
 * @param amount - Amount in main currency unit
 * @param currency - Currency code (default: INR)
 * @param defaultValue - Default value if conversion fails
 * @returns Amount in subunits or default
 * @throws Error if amount exceeds safe limits
 */
export function safeAmountToSubunits(
  amount: any,
  currency: string = 'INR',
  defaultValue?: number
): number {
  const MAX_AMOUNT_INR = 10_000_000; // 1 crore rupees
  const MAX_AMOUNT_USD = 150_000; // $150k USD
  const MIN_AMOUNT = 0.01; // Minimum 1 paisa/cent

  const num = safeNumber(amount, defaultValue ?? 0);

  // Apply currency-specific limits
  const maxAmount = currency === 'INR' ? MAX_AMOUNT_INR : MAX_AMOUNT_USD;

  if (num > maxAmount) {
    throw new Error(
      `Amount ${num} ${currency} exceeds maximum allowed (${maxAmount} ${currency})`
    );
  }

  if (num > 0 && num < MIN_AMOUNT) {
    throw new Error(
      `Amount ${num} ${currency} is below minimum allowed (${MIN_AMOUNT} ${currency})`
    );
  }

  // Convert to subunits (multiply by 100)
  const subunits = Math.round(num * 100);

  // Verify result is a safe integer
  if (!Number.isSafeInteger(subunits)) {
    throw new Error(
      `Amount conversion resulted in unsafe integer: ${subunits}. Original amount: ${num}`
    );
  }

  return subunits;
}

/**
 * Safely converts subunits back to main currency
 * @param subunits - Amount in subunits (paise/cents)
 * @param defaultValue - Default value if conversion fails
 * @returns Amount in main currency unit
 */
export function safeSubunitsToAmount(subunits: any, defaultValue: number = 0): number {
  const num = safeNumber(subunits, defaultValue);
  return num / 100;
}

/**
 * Validates that a number is within a safe range
 * @param value - Value to validate
 * @param min - Minimum allowed value (inclusive)
 * @param max - Maximum allowed value (inclusive)
 * @param defaultValue - Default value if validation fails
 * @returns Valid number or default
 */
export function safeNumberInRange(
  value: any,
  min: number,
  max: number,
  defaultValue?: number
): number {
  const num = safeNumber(value, defaultValue ?? min);

  if (num < min) return defaultValue ?? min;
  if (num > max) return defaultValue ?? max;

  return num;
}

/**
 * Safely parses an integer from string
 * @param value - String to parse
 * @param defaultValue - Default value if parse fails
 * @param radix - Radix for parsing (default: 10)
 * @returns Parsed integer or default
 */
export function safeParseInt(value: any, defaultValue: number = 0, radix: number = 10): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.trunc(value) : defaultValue;
  }

  if (typeof value !== 'string') {
    return defaultValue;
  }

  const parsed = parseInt(value, radix);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

/**
 * Type guard to check if value is a safe number
 * @param value - Value to check
 * @returns True if value is a finite number
 */
export function isSafeNumber(value: any): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
