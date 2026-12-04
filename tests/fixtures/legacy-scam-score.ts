// Frozen copy of the scoring that shipped before the rebuild (commit b04e371).
// Used only to report before/after numbers. Do not edit.

interface LocalAnalysis {
  redFlags: string[];
  riskScore: number;
}

const FREE_EMAIL_DOMAINS = [
  'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'aol.com',
  'mail.com', 'protonmail.com', 'zoho.com', 'yandex.com', 'icloud.com',
];

const PAYMENT_KEYWORDS = [
  'pay', 'fee', 'deposit', 'wire transfer', 'money order', 'western union',
  'gift card', 'prepaid card', 'bitcoin', 'cryptocurrency', 'upfront cost',
  'processing fee', 'registration fee', 'training fee',
];

const URGENCY_KEYWORDS = [
  'act now', 'limited time', 'immediate hire', 'urgent', 'don\'t miss',
  'expires soon', 'today only', 'right away', 'immediately available',
  'respond immediately', 'asap',
];

const TOO_GOOD_PATTERNS = [
  /\$\d{2,3},?\d{3}\s*per\s*month/i,
  /\$\d{4,}\s*per\s*(week|day)/i,
  /no\s*experience\s*(needed|required|necessary)/i,
  /work\s*from\s*home.*\$\d{3,}/i,
  /guaranteed\s*(income|salary|earnings)/i,
  /unlimited\s*(earning|income)/i,
  /make\s*\$\d{4,}\s*(a|per)\s*(week|day)/i,
];

export function legacyAnalyzeJobText(jobText: string): LocalAnalysis {
  const redFlags: string[] = [];
  const lowerText = jobText.toLowerCase();

  // Check for free email domains in the text
  for (const domain of FREE_EMAIL_DOMAINS) {
    if (lowerText.includes(domain)) {
      redFlags.push(`Uses free email domain (${domain}) instead of a company email address.`);
      break; // Only flag once for email domains
    }
  }

  // Check for payment requests
  const foundPaymentKeywords: string[] = [];
  for (const keyword of PAYMENT_KEYWORDS) {
    if (lowerText.includes(keyword)) {
      foundPaymentKeywords.push(keyword);
    }
  }
  if (foundPaymentKeywords.length > 0) {
    redFlags.push(`Contains payment-related language: ${foundPaymentKeywords.join(', ')}. Legitimate employers do not ask candidates to pay fees.`);
  }

  // Check for urgency language
  const foundUrgencyKeywords: string[] = [];
  for (const keyword of URGENCY_KEYWORDS) {
    if (lowerText.includes(keyword)) {
      foundUrgencyKeywords.push(keyword);
    }
  }
  if (foundUrgencyKeywords.length > 0) {
    redFlags.push(`Uses high-pressure urgency language: ${foundUrgencyKeywords.join(', ')}.`);
  }

  // Check for too-good-to-be-true patterns
  for (const pattern of TOO_GOOD_PATTERNS) {
    if (pattern.test(jobText)) {
      redFlags.push('Contains potentially unrealistic salary or benefit claims.');
      break;
    }
  }

  // Check for vague descriptions
  const hasSpecificRequirements =
    lowerText.includes('years of experience') ||
    lowerText.includes('bachelor') ||
    lowerText.includes('master') ||
    lowerText.includes('degree') ||
    lowerText.includes('certification') ||
    lowerText.includes('proficient in') ||
    lowerText.includes('experience with') ||
    lowerText.includes('knowledge of') ||
    lowerText.includes('skills in');

  if (!hasSpecificRequirements && jobText.length > 100) {
    redFlags.push('Job description lacks specific requirements, qualifications, or skills -- a common trait of scam postings.');
  }

  // Calculate risk score: 0 = safe, 100 = very risky
  const maxFlags = 5;
  const riskScore = Math.min(100, Math.round((redFlags.length / maxFlags) * 100));

  return { redFlags, riskScore };
}
