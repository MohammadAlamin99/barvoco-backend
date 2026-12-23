const BENGALI_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

/**
 * Normalizes and validates Bangladeshi mobile phone number.
 * Supports:
 * - Bengali numerals (০-৯)
 * - Leading +88, 88, or none
 * - Strips all spaces, dashes, parentheses, dots
 * - Ensures it strictly matches 11 digits starting with 01[3-9]
 * Returns normalized 11-digit string '01XXXXXXXXX' if valid, or null if invalid.
 */
export function normalizeBdPhone(phone: unknown): string | null {
  if (typeof phone !== "string") return null;

  let cleaned = phone.trim();
  for (let i = 0; i < 10; i++) {
    cleaned = cleaned.replaceAll(BENGALI_DIGITS[i], String(i));
  }
  cleaned = cleaned.replace(/[\s\-\(\)\.]/g, "");

  const match = cleaned.match(/^(?:\+?88)?(01[3-9]\d{8})$/);
  if (!match) return null;

  return match[1]; // Exactly 11 digits: 01XXXXXXXXX
}

export function sanitizeBdPhone(phone: unknown): string {
  if (typeof phone !== "string") return "";
  let cleaned = phone.trim();
  for (let i = 0; i < 10; i++) {
    cleaned = cleaned.replaceAll(BENGALI_DIGITS[i], String(i));
  }
  return cleaned.replace(/[\s\-\(\)\.]/g, "");
}
