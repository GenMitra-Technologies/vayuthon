/** Extra checks complement HTML constraints without changing submitted values. */
export interface FieldRules {
  type?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: string;
  max?: string;
}

export function fieldError(value: string, rules: FieldRules): string {
  const text = rules.type === 'password' ? value : value.trim();
  if (rules.maxLength && rules.maxLength > 0 && value.length > rules.maxLength) return `Use no more than ${rules.maxLength} characters.`;
  if (!text) return rules.required ? 'Please complete this field.' : '';
  if (rules.minLength && text.length < rules.minLength) return `Use at least ${rules.minLength} characters.`;
  if (rules.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'Enter a valid email address, such as name@college.edu.';
  if (rules.type === 'tel') {
    // Local forms can add a stricter pattern; public contacts may be international.
    const phone = text.replace(/[\s()-]/g, '');
    if (!/^\+?\d{7,15}$/.test(phone)) return 'Enter a valid phone number with 7–15 digits and an optional country code.';
  }
  if (rules.type === 'url') {
    try {
      const url = new URL(text);
      if (!['https:', 'http:'].includes(url.protocol)) return 'Use a complete http:// or https:// URL.';
    } catch { return 'Enter a complete URL, such as https://example.com.'; }
  }
  if (rules.type === 'number') {
    const number = Number(text);
    if (!Number.isFinite(number)) return 'Enter a valid number.';
    if (rules.min && number < Number(rules.min)) return `Enter ${rules.min} or more.`;
    if (rules.max && number > Number(rules.max)) return `Enter ${rules.max} or less.`;
  }
  return '';
}
