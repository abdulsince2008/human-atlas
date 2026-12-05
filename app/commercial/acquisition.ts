export type AcquisitionInterestType =
  | 'full_acquisition'
  | 'technical_demo'
  | 'ip_and_data_diligence'
  | 'exclusivity_or_partnership'
  | 'general_offer';

export const ACQUISITION_INTEREST_OPTIONS: readonly {
  id: AcquisitionInterestType;
  label: string;
  description: string;
}[] = [
  {
    id: 'full_acquisition',
    label: 'Full Asset Acquisition (100% Ownership Transfer)',
    description: 'Acquire full original source code, branding, domain & compiled asset bundles.',
  },
  {
    id: 'technical_demo',
    label: 'Technical & Curriculum Walkthrough',
    description: 'Schedule an architecture, 3D pipeline, or database walkthrough.',
  },
  {
    id: 'ip_and_data_diligence',
    label: 'IP, Data Licensing & Security Diligence',
    description: 'Review open dataset boundaries (CC BY 4.0 / MIT) and third-party notices.',
  },
  {
    id: 'exclusivity_or_partnership',
    label: 'Commercial Licensing / Institutional Distribution',
    description: 'Discuss non-exclusive licensing or educational distribution agreements.',
  },
  {
    id: 'general_offer',
    label: 'Submit Acquisition Offer / Inquiry',
    description: 'Send a direct acquisition inquiry or preliminary offer range.',
  },
];

export const ACQUISITION_PUBLIC_STATUS = {
  statusCode: 'open_to_offers' as const,
  statusLabel: 'Open to Acquisition Offers',
  revenueDisclosure: 'Pre-Revenue Software Asset ($0 Verified Revenue)',
  valuationNote: 'Private valuation / asking guidance available on serious buyer enquiry.',
};

export interface AcquisitionEnquiryInput {
  name: string;
  email: string;
  organization: string;
  interestType: AcquisitionInterestType;
  offerOrBudget: string;
  message: string;
  companyWebsite?: string;
  sourceRoute?: string;
}

export interface ValidatedAcquisitionEnquiry {
  name: string;
  email: string;
  organization: string | null;
  interestType: AcquisitionInterestType;
  offerOrBudget: string | null;
  message: string;
  sourceRoute: string;
}

export interface PersistedAcquisitionEnquiryRecord extends ValidatedAcquisitionEnquiry {
  id: string;
  referenceCode: string;
  status: 'received';
  createdAt: number;
}

export interface AcquisitionPublicConfig {
  ok: true;
  status: 'open_to_offers';
  statusLabel: string;
  revenueDisclosure: string;
  enquiryBackendReady: boolean;
  contactEmail: string | null;
  mailtoFallbackAvailable: boolean;
}

const VALID_INTEREST_TYPES = new Set<string>(ACQUISITION_INTEREST_OPTIONS.map((o) => o.id));
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cleanInlineText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  let normalized = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    normalized += code <= 31 || code === 127 ? ' ' : raw[i];
  }
  return normalized.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanMessageText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  let normalized = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    const keepNewlineOrTab = code === 9 || code === 10 || code === 13;
    if (!keepNewlineOrTab && (code <= 31 || code === 127)) {
      continue;
    }
    normalized += raw[i];
  }
  return normalized.trim().slice(0, maxLen);
}

export function validateAcquisitionEnquiryInput(
  raw: Record<string, unknown>,
):
  | { ok: true; value: ValidatedAcquisitionEnquiry }
  | { ok: false; code: string; field: string; error: string } {
  // Honeypot anti-spam trap: must remain blank for legitimate browser submissions
  const trap =
    cleanInlineText(raw.companyWebsite, 120) || cleanInlineText(raw.website, 120);
  if (trap.length > 0) {
    return {
      ok: false,
      code: 'HONEYPOT_TRIGGERED',
      field: 'companyWebsite',
      error: 'Unable to submit form. Please refresh and try again.',
    };
  }

  const name = cleanInlineText(raw.name, 120);
  if (name.length < 2) {
    return {
      ok: false,
      code: 'INVALID_NAME',
      field: 'name',
      error: 'Enter your full name or representative name (at least 2 characters).',
    };
  }

  const email = cleanInlineText(raw.email, 160).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    return {
      ok: false,
      code: 'INVALID_EMAIL',
      field: 'email',
      error: 'Enter a valid business or personal email address for follow-up.',
    };
  }

  const organization = cleanInlineText(raw.organization, 160) || null;

  const rawInterest = cleanInlineText(raw.interestType, 64);
  const interestType: AcquisitionInterestType = VALID_INTEREST_TYPES.has(rawInterest)
    ? (rawInterest as AcquisitionInterestType)
    : 'full_acquisition';

  const offerOrBudget = cleanInlineText(raw.offerOrBudget, 120) || null;

  const message = cleanMessageText(raw.message, 3000);
  if (message.length < 15) {
    return {
      ok: false,
      code: 'INVALID_MESSAGE',
      field: 'message',
      error: 'Provide brief context or due-diligence questions (at least 15 characters).',
    };
  }

  const rawRoute = cleanInlineText(raw.sourceRoute, 64);
  const sourceRoute = rawRoute && /^[a-z0-9/_-]{1,64}$/i.test(rawRoute) ? rawRoute : '/acquisition';

  return {
    ok: true,
    value: {
      name,
      email,
      organization,
      interestType,
      offerOrBudget,
      message,
      sourceRoute,
    },
  };
}

export function buildAcquisitionReferenceCode(enquiryId: string): string {
  const clean = enquiryId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const tail = clean.slice(-6).padStart(6, '0');
  return `ACQ-${tail}`;
}
