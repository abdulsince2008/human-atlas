import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACQUISITION_INTEREST_OPTIONS,
  ACQUISITION_PUBLIC_STATUS,
  buildAcquisitionReferenceCode,
  validateAcquisitionEnquiryInput,
} from './acquisition';

test('ACQUISITION_PUBLIC_STATUS reflects pre-revenue open-to-offers framing accurately', () => {
  assert.equal(ACQUISITION_PUBLIC_STATUS.statusCode, 'open_to_offers');
  assert.equal(ACQUISITION_PUBLIC_STATUS.statusLabel, 'Open to Acquisition Offers');
  assert.match(ACQUISITION_PUBLIC_STATUS.revenueDisclosure, /\$0/);
  assert.ok(ACQUISITION_INTEREST_OPTIONS.length >= 5);
});

test('validateAcquisitionEnquiryInput accepts clean buyer inputs and sanitizes control characters', () => {
  const res = validateAcquisitionEnquiryInput({
    name: '  Elena \x07Vance\n ',
    email: 'ELENA@EDTECH-PARTNERS.COM ',
    organization: '  EdTech Ventures ',
    interestType: 'technical_demo',
    offerOrBudget: '  Open / Requesting call ',
    message: 'Interested in reviewing the Three.js loader\x00 and D1 migration architecture.',
    sourceRoute: '/acquisition',
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value.name, 'Elena Vance');
    assert.equal(res.value.email, 'elena@edtech-partners.com');
    assert.equal(res.value.organization, 'EdTech Ventures');
    assert.equal(res.value.interestType, 'technical_demo');
    assert.equal(res.value.offerOrBudget, 'Open / Requesting call');
    assert.equal(res.value.message.includes('\x00'), false);
    assert.equal(res.value.sourceRoute, '/acquisition');
  }
});

test('validateAcquisitionEnquiryInput blocks honeypot traps and malformed fields', () => {
  const bot1 = validateAcquisitionEnquiryInput({
    name: 'Bot Buyer',
    email: 'bot@example.com',
    message: 'Automated spam message trying to bypass checks.',
    companyWebsite: 'https://spam.example.com',
  });
  assert.equal(bot1.ok, false);
  if (!bot1.ok) assert.equal(bot1.code, 'HONEYPOT_TRIGGERED');

  const bot2 = validateAcquisitionEnquiryInput({
    name: 'Bot Buyer 2',
    email: 'bot2@example.com',
    message: 'Automated spam message trying website field.',
    website: 'http://evil.invalid',
  });
  assert.equal(bot2.ok, false);
  if (!bot2.ok) assert.equal(bot2.code, 'HONEYPOT_TRIGGERED');

  const shortName = validateAcquisitionEnquiryInput({
    name: 'A',
    email: 'buyer@company.com',
    message: 'Looking for architecture documentation.',
  });
  assert.equal(shortName.ok, false);
  if (!shortName.ok) assert.equal(shortName.code, 'INVALID_NAME');

  const badEmail = validateAcquisitionEnquiryInput({
    name: 'Jordan Lee',
    email: 'not-an-email',
    message: 'Looking for architecture documentation.',
  });
  assert.equal(badEmail.ok, false);
  if (!badEmail.ok) assert.equal(badEmail.code, 'INVALID_EMAIL');

  const shortMsg = validateAcquisitionEnquiryInput({
    name: 'Jordan Lee',
    email: 'jordan@company.com',
    message: 'Hi',
  });
  assert.equal(shortMsg.ok, false);
  if (!shortMsg.ok) assert.equal(shortMsg.code, 'INVALID_MESSAGE');
});

test('validateAcquisitionEnquiryInput falls back invalid interestType and unsafe sourceRoute cleanly', () => {
  const res = validateAcquisitionEnquiryInput({
    name: "O'Connor Buyers",
    email: 'acquisitions@healthlearn.org',
    interestType: 'invalid_enum_value',
    message: "Please share transfer checklist & D1 migration notes for O'Connor Health.",
    sourceRoute: 'javascript:alert(1)',
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value.interestType, 'full_acquisition');
    assert.equal(res.value.sourceRoute, '/acquisition');
    assert.equal(res.value.name, "O'Connor Buyers");
  }
});

test('buildAcquisitionReferenceCode formats deterministic ACQ-XXXXXX IDs', () => {
  assert.equal(buildAcquisitionReferenceCode('acq_0192abc99f'), 'ACQ-ABC99F');
  assert.equal(buildAcquisitionReferenceCode('x9'), 'ACQ-0000X9');
});
