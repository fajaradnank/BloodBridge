// Pure helpers for FR5 Hospital and Blood Bank Profile (wireframes B04 and H11).

// Read-only fields (cannot be edited, never written by this screen).
export const READ_ONLY_FIELDS = [
  ['name', 'Name'],
  ['type', 'Type'],
  ['registrationNumber', 'Registration no.'],
  ['licenseNumber', 'License no.'],
  ['officialEmail', 'Official email'],
  ['status', 'Status'],
  ['approvedAt', 'Approval date'],
];

// Editable fields, the only ones the service writes.
export const EDITABLE_FIELDS = ['address', 'contactPerson', 'contactPhone', 'website', 'location'];

// Wording comes from the wireframes: blood bank = B04, hospital = H11.
export const VARIANTS = {
  bloodbank: {
    gpsLabel: 'Use my location',
    errors: {
      address: 'Enter the address.',
      location: 'Use my location to set the location.',
      contactPerson: 'Enter the contact person.',
      contactPhone: 'Enter a valid phone number.',
      website: 'Enter a valid web address, e.g. https://example.com.',
    },
    saveError: 'Could not save. Your old details are kept.',
    saveLabel: 'Save',
    phoneHint: 'For example 0300-0000000',
  },
  hospital: {
    gpsLabel: 'Use my current location (GPS)',
    errors: {
      address: 'Address is required.',
      location: 'Use my current location (GPS) to set the location.',
      contactPerson: 'Contact person is required.',
      contactPhone: 'Enter a valid Pakistani mobile number, e.g. 03XXXXXXXXX.',
      website: 'Enter a valid web address, e.g. https://example.com.',
    },
    saveError: "We couldn't save your changes. Your old details are kept. Try again.",
    saveLabel: 'Save changes',
    phoneHint: 'Pakistani mobile format.',
  },
};

export const GPS_MESSAGES = {
  denied: 'Location access is blocked. Your old location is kept.',
  unsupported: 'Your device does not support location. Your old location is kept.',
  failed: 'Could not get your location. Please allow location access and try again.',
};

// "0300-0000000", "0300 0000000", "+92 300 0000000" -> "03000000000"; null if not a PK mobile.
export function normalizePhone(value) {
  const compact = String(value ?? '').replace(/[\s-]/g, '');
  if (/^03\d{9}$/.test(compact)) return compact;
  if (/^\+923\d{9}$/.test(compact)) return '0' + compact.slice(3);
  return null;
}

// Optional field: empty is fine; otherwise must be an http(s) URL with a dotted host.
export function isValidWebsite(value) {
  const text = String(value ?? '').trim();
  if (!text) return true;
  try {
    const u = new URL(text);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
  } catch {
    return false;
  }
}

// values: { address, contactPerson, contactPhone, website, location:{lat,lng}|null }
// Returns { field: message } for invalid fields only. Empty object = valid.
export function validateProfile(values, variant) {
  const msg = VARIANTS[variant].errors;
  const errors = {};
  if (!String(values.address ?? '').trim()) errors.address = msg.address;
  if (!String(values.contactPerson ?? '').trim()) errors.contactPerson = msg.contactPerson;
  if (!normalizePhone(values.contactPhone)) errors.contactPhone = msg.contactPhone;
  if (!isValidWebsite(values.website)) errors.website = msg.website;
  const loc = values.location;
  if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') errors.location = msg.location;
  return errors;
}

const norm = (v) => String(v ?? '').toLowerCase().replace(/[\s_-]/g, '');
export const typeLabel = (t) => (norm(t).includes('bloodbank') ? 'Blood bank' : norm(t).includes('hospital') ? 'Hospital' : String(t ?? ''));
export const statusLabel = (st) => ({ approved: 'Approved', pending: 'Pending approval', rejected: 'Rejected' }[norm(st)] ?? String(st ?? ''));
export const isApprovedStatus = (st) => norm(st) === 'approved';

export function formatDate(date) {
  return date ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

// Keyless Google Maps embed, shows a pin at the saved GPS point.
export function mapEmbedUrl(loc) {
  return `https://www.google.com/maps?q=${loc.lat},${loc.lng}&z=15&output=embed`;
}
