
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

// Firebase needs the phone as +92XXXXXXXXXX.
// Accepts 03001234567, +923001234567 or 923001234567 (spaces/dashes ignored).
// Returns null if it is not a valid Pakistani mobile number.
export function toInternationalPhone(input) {
  const cleaned = String(input).replace(/[\s\-()]/g, "");
  if (/^03\d{9}$/.test(cleaned)) return "+92" + cleaned.slice(1);
  if (/^\+923\d{9}$/.test(cleaned)) return cleaned;
  if (/^923\d{9}$/.test(cleaned)) return "+" + cleaned;
  return null;
}

// Stored phones look like +923001234567. 
export function toDisplayPhone(stored = "") {
  const match = /^\+92(3\d{2})(\d{7})$/.exec(stored);
  return match ? `0${match[1]} ${match[2]}` : stored;
}

// "+923123459988" -> "0312 ••• 9988" 
export function maskPhone(e164) {
  const local = toDisplayPhone(e164).replace(/\s/g, "");
  return `${local.slice(0, 4)} \u2022\u2022\u2022 ${local.slice(-4)}`;
}


export function readProfile(data) {
  const sms = data.smsAlerts === true;
  const email = data.emailAlerts === true;
  return {
    name: data.name ?? "",
    phone: data.phone ?? "",
    email: data.email ?? "",
    bloodGroup: data.bloodGroup ?? "",
    hasLocation:
      typeof data.location?.lat === "number" && typeof data.location?.lng === "number",
    isAvailable: data.isAvailable === true,
    smsAlerts: sms,
    emailAlerts: email,
    alertConsent: data.alertConsent ?? (sms || email),
  };
}

export function toFormValues(p) {
  return {
    name: p.name,
    phone: toDisplayPhone(p.phone),
    bloodGroup: p.bloodGroup,
    isAvailable: p.isAvailable,
    alertConsent: p.alertConsent,
    smsAlerts: p.smsAlerts,
    emailAlerts: p.emailAlerts,
  };
}

export function validate(values) {
  const errors = {};
  if (values.name.trim().length < 2) {
    errors.name = "Enter your full name (at least 2 characters).";
  }
  if (toInternationalPhone(values.phone) === null) {
    errors.phone = "Enter a valid Pakistani mobile number, e.g. 03XXXXXXXXX.";
  }
  if (!BLOOD_GROUPS.includes(values.bloodGroup)) {
    errors.bloodGroup = "Select your blood group.";
  }
  if (values.alertConsent && !values.smsAlerts && !values.emailAlerts) {
    errors.channels = "Select at least one channel while Alert consent is on.";
  }
  return errors;
}