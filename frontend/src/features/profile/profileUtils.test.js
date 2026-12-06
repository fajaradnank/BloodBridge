import { describe, it, expect } from 'vitest';
import { normalizePhone, isValidWebsite, validateProfile } from './profileUtils';

describe('normalizePhone', () => {
  it.each([['0300-0000000', '03000000000'], ['0300 0000000', '03000000000'], ['03001234567', '03001234567'], ['+92 300 1234567', '03001234567']])
    ('accepts %s', (i, o) => expect(normalizePhone(i)).toBe(o));
  it.each(['0300-12', '12345', '04001234567', 'abc', ''])('rejects "%s"', (v) => expect(normalizePhone(v)).toBeNull());
});

describe('isValidWebsite', () => {
  it.each(['', 'https://cityblood.org', 'http://a.co'])('accepts "%s"', (v) => expect(isValidWebsite(v)).toBe(true));
  it.each(['123', 'cityblood.org', 'ftp://a.org', 'https://localhost'])('rejects "%s"', (v) => expect(isValidWebsite(v)).toBe(false));
});

describe('validateProfile', () => {
  const ok = { address: 'Block 4', contactPerson: 'Nadia', contactPhone: '0300-0000000', website: '', location: { lat: 24.8, lng: 67 } };
  it('passes a valid profile', () => expect(validateProfile(ok, 'bloodbank')).toEqual({}));
  it('flags every bad field with the B04 wording', () => {
    const e = validateProfile({ address: ' ', contactPerson: '', contactPhone: '0300-12', website: '123', location: null }, 'bloodbank');
    expect(Object.keys(e).sort()).toEqual(['address', 'contactPerson', 'contactPhone', 'location', 'website']);
    expect(e.address).toBe('Enter the address.');
  });
  it('uses the H11 wording for hospitals', () =>
    expect(validateProfile({ ...ok, address: '' }, 'hospital').address).toBe('Address is required.'));
});
