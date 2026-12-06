// Firestore access for the organization profile.
// Your app stores organisations at  organisations/{uid}  (see App.jsx findOrganisation / OrgOtpVerify).
// I have not seen the exact field names, so each logical field lists the names it will try, in order.
// Edit FIELD_KEYS to match OrgOtpVerify if any are different. Saving writes back to the key that exists.
import { doc, getDoc, updateDoc, serverTimestamp, GeoPoint } from 'firebase/firestore';
import { db } from '../../firebase';
import { normalizePhone } from './profileUtils';

const COLLECTION = 'organisations';

const FIELD_KEYS = {
  name: ['name', 'organizationName', 'organisationName', 'orgName'],
  type: ['type', 'organizationType', 'orgType'],
  registrationNumber: ['registrationNumber', 'registrationNo', 'registrationNum'],
  licenseNumber: ['licenseNumber', 'licenceNumber', 'licenseNo', 'licenceNo'],
  officialEmail: ['officialEmail', 'email'],
  status: ['status'],
  approvedAt: ['approvedAt', 'approvalDate', 'decisionDate', 'reviewedAt'],
  address: ['address'],
  contactPerson: ['contactPerson'],
  contactPhone: ['contactPhone', 'phone'],
  website: ['website'],
  location: ['location', 'gps', 'coordinates'],
};

const refFor = (orgId) => doc(db, COLLECTION, orgId);
const keyIn = (data, name) => FIELD_KEYS[name].find((k) => k in data) ?? FIELD_KEYS[name][0];
const pick = (data, name) => data[keyIn(data, name)];
const toDate = (ts) => (ts?.toDate ? ts.toDate() : ts ? new Date(ts) : null);

function parseLocation(v) {
  if (v && typeof v.lat === 'number' && typeof v.lng === 'number') return { lat: v.lat, lng: v.lng };
  if (v && typeof v.latitude === 'number' && typeof v.longitude === 'number') return { lat: v.latitude, lng: v.longitude };
  return null;
}

function parse(snap) {
  if (!snap.exists()) throw new Error('profile-missing');
  const d = snap.data();
  return {
    name: pick(d, 'name') ?? '',
    type: pick(d, 'type') ?? '',
    registrationNumber: pick(d, 'registrationNumber') ?? '',
    licenseNumber: pick(d, 'licenseNumber') ?? '',
    officialEmail: pick(d, 'officialEmail') ?? '',
    status: pick(d, 'status') ?? 'pending',
    approvedAt: toDate(pick(d, 'approvedAt')),
    address: pick(d, 'address') ?? '',
    contactPerson: pick(d, 'contactPerson') ?? '',
    contactPhone: pick(d, 'contactPhone') ?? '',
    website: pick(d, 'website') ?? '',
    location: parseLocation(pick(d, 'location')),
  };
}

export async function loadProfile(orgId) {
  return parse(await getDoc(refFor(orgId)));
}

// Writes ONLY the editable fields, into the keys the document already uses.
// Location keeps its existing shape (GeoPoint, {latitude,longitude} or {lat,lng}).
export async function saveProfile(orgId, values) {
  const ref = refFor(orgId);
  const data = (await getDoc(ref)).data() ?? {};
  const locKey = keyIn(data, 'location');
  const old = data[locKey];
  const { lat, lng } = values.location;
  const location =
    old && typeof old.isEqual === 'function' ? new GeoPoint(lat, lng)
    : old && typeof old.latitude === 'number' ? { latitude: lat, longitude: lng }
    : { lat, lng };

  await updateDoc(ref, {
    [keyIn(data, 'address')]: values.address.trim(),
    [keyIn(data, 'contactPerson')]: values.contactPerson.trim(),
    [keyIn(data, 'contactPhone')]: normalizePhone(values.contactPhone),
    [keyIn(data, 'website')]: (values.website ?? '').trim(),
    [locKey]: location,
    updatedAt: serverTimestamp(),
  });
  return loadProfile(orgId);
}
