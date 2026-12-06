// DonorProfile.jsx
// Screen D06 - Donor Profile (FR4).
// STEP 6: everything is editable, including the phone number, which must be
// verified by an SMS code before it is saved.

import { useEffect, useRef, useState } from "react";
import {
  PhoneAuthProvider,
  RecaptchaVerifier,
  updatePhoneNumber,
  linkWithCredential,
} from "firebase/auth";
import { doc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../../firebase"
import "./DonorRegistration.css"; // reuse the donor form look (donor-card, donor-field...)
import "./DonorProfile.css";
import {
  BLOOD_GROUPS,
  toInternationalPhone,
  toDisplayPhone,
  maskPhone,
  readProfile,
  toFormValues,
  validate,
} from "./donorProfileUtils";

const SAVE_FAILED = "We couldn't save your changes. Your old details are kept. Try again.";

// Firebase needs the phone as +92XXXXXXXXXX (same helper as DonorRegistration.jsx).
// Accepts 03001234567, +923001234567 or 923001234567 (spaces/dashes ignored).
// Returns null if it is not a valid Pakistani mobile number.


// Stored phones look like +923001234567. The wireframe shows 0300 1234567.


// "+923123459988" -> "0312 ••• 9988" (shown on the verify panel)


// Turns the raw Firestore document into the simple shape this screen uses.


// The part of the profile that lives in the editable form.
// Note: the form keeps the phone in DISPLAY style (0300 1234567), as the donor types it.


// Checks the editable fields. Returns an object of errors; {} means all good.


// onSaved: given by App.jsx, called after a successful save with the new values
function DonorProfile({ onSaved }) {
  const [profile, setProfile] = useState(null);      // what is SAVED in Firestore
  const [values, setValues] = useState(null);        // what is in the FORM
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const [status, setStatus] = useState("loading");   // "loading" | "ready" | "error"
  const [reloadKey, setReloadKey] = useState(0);

  // Location: a position captured by the button but NOT saved yet ({lat, lng} or null)
  const [newLocation, setNewLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");

  // Phone verification (D06.3)
  const [phase, setPhase] = useState("form");        // "form" | "verify"
  const [verificationId, setVerificationId] = useState(""); // Firebase's "code was sent" ticket
  const [pendingPhone, setPendingPhone] = useState("");     // new number, +92 style
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [verifying, setVerifying] = useState(false);
  // true once Firebase has accepted the new number but Firestore is not saved yet
  const [phoneApplied, setPhoneApplied] = useState(false);

  const captchaBoxRef = useRef(null); // invisible CAPTCHA lives in this <div>

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const user = auth.currentUser;
        if (!user) throw new Error("not-signed-in");
        const snap = await getDoc(doc(db, "users", user.uid));
        if (!snap.exists()) throw new Error("no-profile");
        if (!cancelled) {
          const loaded = readProfile(snap.data());
          setProfile(loaded);
          setValues(toFormValues(loaded));
          setStatus("ready");
        }
      } catch (err) {
        console.error("Could not load donor profile:", err);
        if (!cancelled) setStatus("error");
      }
    }

    load();
    return () => { cancelled = true; };
  }, [reloadKey]);

  // Text box and dropdown changes (name, phone, bloodGroup).
  function handleChange(event) {
    const { name, value } = event.target;
    setValues((old) => ({ ...old, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
    setSaveError("");
    setJustSaved(false);
  }

  // Checkbox changes (isAvailable, alertConsent, smsAlerts, emailAlerts).
  function handleToggle(event) {
    const { name, checked } = event.target;
    setValues((old) => {
      const next = { ...old, [name]: checked };
      if (name === "alertConsent" && checked && !old.smsAlerts && !old.emailAlerts) {
        next.smsAlerts = true;
        next.emailAlerts = true;
      }
      return next;
    });
    setErrors((old) => ({ ...old, channels: undefined }));
    setSaveError("");
    setJustSaved(false);
  }

  function handleUpdateLocation() {
    setLocationError("");
    setSaveError("");
    setJustSaved(false);

    if (!navigator.geolocation) {
      setLocationError("Your device does not support location. Your old location is kept.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setNewLocation({ lat: Number(latitude.toFixed(4)), lng: Number(longitude.toFixed(4)) });
        setLocating(false);
      },
      (error) => {
        setLocationError(
          error.code === 1
            ? "Location access is blocked. Your old location is kept."
            : "We couldn't get your location. Try again. Your old location is kept."
        );
        setLocating(false);
      },
      { timeout: 15000 }
    );
  }

  // ---------------------------------------------------------------
  // Writes everything to Firestore. newPhone is "+92..." if the phone
  // changed (and was verified), or null if it did not change.
  // Throws on failure; the caller shows the error.
  // ---------------------------------------------------------------
  async function saveProfile(newPhone) {
    const user = auth.currentUser;
    if (!user) throw new Error("not-signed-in");
    // Firestore queues writes while offline instead of failing, so check first.
    if (!navigator.onLine) throw new Error("offline");

    const changes = {
      name: values.name.trim(),
      bloodGroup: values.bloodGroup,
      isAvailable: values.isAvailable,
      alertConsent: values.alertConsent,
      smsAlerts: values.smsAlerts,
      emailAlerts: values.emailAlerts,
    };
    if (newPhone) changes.phone = newPhone;

    const update = { ...changes, updatedAt: serverTimestamp() };
    if (newLocation) {
      update.location = {
        text: "Current location (GPS)",
        lat: newLocation.lat,
        lng: newLocation.lng,
      };
    }

    await updateDoc(doc(db, "users", user.uid), update);

    // Success: the saved copy and the form now match.
    const nextProfile = {
      ...profile,
      ...changes,
      hasLocation: newLocation ? true : profile.hasLocation,
    };
    setProfile(nextProfile);
    setValues(toFormValues(nextProfile));
    setNewLocation(null);
    setJustSaved(true);
    if (onSaved) onSaved(update.location ? { ...changes, location: update.location } : changes);
  }

  // ---------------------------------------------------------------
  // The phone changed: ask Firebase to text a code to the NEW number.
  // ---------------------------------------------------------------
  async function sendCode(newPhone) {
    let verifier = null;
    try {
      if (!navigator.onLine) throw new Error("offline");

      // Firebase needs a CAPTCHA to send any SMS. "invisible" = the donor sees nothing.
      verifier = new RecaptchaVerifier(auth, captchaBoxRef.current, { size: "invisible" });
      const id = await new PhoneAuthProvider(auth).verifyPhoneNumber(newPhone, verifier);

      setVerificationId(id);
      setPendingPhone(newPhone);
      setCode("");
      setCodeError("");
      setPhoneApplied(false);
      setPhase("verify"); // show the "Verify your new number" panel
    } catch (err) {
      console.error("Could not send code:", err);
      if (err.code === "auth/invalid-phone-number") {
        setErrors({ phone: "Enter a valid Pakistani mobile number, e.g. 03XXXXXXXXX." });
      } else if (err.code === "auth/too-many-requests") {
        setSaveError("Too many attempts. Please wait a while and try again.");
      } else {
        setSaveError("We couldn't send the code. Check your connection and try again.");
      }
    } finally {
      if (verifier) verifier.clear(); // a CAPTCHA token works only once
      setSaving(false);
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaveError("");
    setJustSaved(false);

    // 1) Validate. If anything is wrong, show the errors and save NOTHING.
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    const newPhone = toInternationalPhone(values.phone);

    // 2a) Phone unchanged: just save (no SMS), exactly like before.
    if (newPhone === profile.phone) {
      try {
        await saveProfile(null);
      } catch (err) {
        console.error("Profile save failed:", err);
        setSaveError(SAVE_FAILED);
      } finally {
        setSaving(false);
      }
      return;
    }

    // 2b) Phone changed: it must be verified first. sendCode turns "saving" off itself.
    await sendCode(newPhone);
  }

  // "Verify and save" on the verify panel (D06.3)
  async function handleVerify(event) {
    event.preventDefault();
    setCodeError("");
    setSaveError("");

    if (!phoneApplied && !/^\d{6}$/.test(code)) {
      setCodeError("Enter the 6-digit code.");
      return;
    }

    setVerifying(true);

    // Part 1: let Firebase check the code and attach the new number to the account.
    // A wrong code throws here, and then NOTHING has changed.
    if (!phoneApplied) {
      try {
        const user = auth.currentUser;
        if (!user) throw new Error("not-signed-in");
        const credential = PhoneAuthProvider.credential(verificationId, code);
        const hasPhoneLogin = user.providerData.some((p) => p.providerId === "phone");
        if (hasPhoneLogin) {
          await updatePhoneNumber(user, credential); // replace the existing phone
        } else {
          await linkWithCredential(user, credential); // account had no phone yet
        }
        setPhoneApplied(true);
      } catch (err) {
        console.error("Phone verification failed:", err);
        setVerifying(false);
        if (err.code === "auth/invalid-verification-code") {
          setCodeError("That code is wrong. Your number was not changed.");
        } else if (err.code === "auth/code-expired") {
          setCodeError("This code has expired. Cancel and try again to get a new one.");
        } else if (
          err.code === "auth/credential-already-in-use" ||
          err.code === "auth/account-exists-with-different-credential"
        ) {
          // Another account already owns this number: back to the form with the error.
          setPhase("form");
          setErrors({ phone: "This phone number is already registered." });
        } else if (err.code === "auth/requires-recent-login") {
          setCodeError("For security, please log out, log in again, and then change your number.");
        } else if (err.code === "auth/network-request-failed") {
          setCodeError("No connection. Check your internet and try again.");
        } else {
          setCodeError("Something went wrong. Your number was not changed. Try again.");
        }
        return;
      }
    }

    // Part 2: the number is verified. Now save everything to Firestore.
    try {
      await saveProfile(pendingPhone);
      setPhase("form");
      setPendingPhone("");
      setVerificationId("");
      setCode("");
      setPhoneApplied(false);
    } catch (err) {
      console.error("Profile save failed:", err);
      // Firebase already has the new number, so pressing the button again
      // only retries this save (no new code needed).
      setSaveError(SAVE_FAILED);
    } finally {
      setVerifying(false);
    }
  }

  // "Cancel" on the verify panel: keep the old number, keep the other edits.
  function handleCancelVerify() {
    setPhase("form");
    setPendingPhone("");
    setVerificationId("");
    setCode("");
    setCodeError("");
    setSaveError("");
    setValues((old) => ({ ...old, phone: toDisplayPhone(profile.phone) }));
  }

  if (status === "loading") {
    return (
      <div className="donor-page">
        <div className="donor-card"><p>Loading your profile...</p></div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="donor-page">
        <div className="donor-card">
          <p className="donor-error">
            We couldn't load your profile. Check your connection and try again.
          </p>
          <button
            type="button"
            className="donor-primary-btn"
            onClick={() => { setStatus("loading"); setReloadKey((k) => k + 1); }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  // ===============================================================
  // The "Verify your new number" panel (D06.3)
  // ===============================================================
  if (phase === "verify") {
    return (
      <div className="donor-page">
        <form className="donor-card" onSubmit={handleVerify} noValidate>
          <h1 className="donor-title">Verify your new number</h1>
          <p className="donor-hint">
            We sent a 6-digit SMS code to {maskPhone(pendingPhone)}.
          </p>

          {phoneApplied ? (
            <p className="dprofile-ok">
              Your new number is verified. Press the button to finish saving.
            </p>
          ) : (
            <div className="donor-field">
              <label htmlFor="code">Verification code</label>
              <input
                id="code"
                name="code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setCodeError(""); }}
                placeholder="6-digit code"
              />
              {codeError && <span className="donor-error" role="alert">{codeError}</span>}
            </div>
          )}

          {saveError && <p className="donor-error" role="alert">{saveError}</p>}

          <div className="dprofile-actions">
            {!phoneApplied && (
              <button
                type="button"
                className="donor-secondary-btn"
                onClick={handleCancelVerify}
                disabled={verifying}
              >
                Cancel
              </button>
            )}
            <button type="submit" className="donor-primary-btn" disabled={verifying}>
              {verifying ? "Saving..." : phoneApplied ? "Save again" : "Verify and save"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Is anything in the form different from what is saved?
  const hasChanges =
    values.name.trim() !== profile.name ||
    toInternationalPhone(values.phone) !== profile.phone ||
    values.bloodGroup !== profile.bloodGroup ||
    values.isAvailable !== profile.isAvailable ||
    values.alertConsent !== profile.alertConsent ||
    values.smsAlerts !== profile.smsAlerts ||
    values.emailAlerts !== profile.emailAlerts ||
    newLocation !== null;

  return (
    <div className="donor-page">
      <form className="donor-card" onSubmit={handleSave} noValidate>
        <h1 className="donor-title">My profile</h1>

        {/* ---------- Full name (EDITABLE) ---------- */}
        <div className="donor-field">
          <label htmlFor="name">Full name *</label>
          <input
            id="name"
            name="name"
            type="text"
            value={values.name}
            onChange={handleChange}
          />
          {errors.name && <span className="donor-error" role="alert">{errors.name}</span>}
        </div>

        {/* ---------- Phone (EDITABLE, verified by SMS when changed) ---------- */}
        <div className="donor-field">
          <label htmlFor="phone">Phone *</label>
          <input
            id="phone"
            name="phone"
            type="tel"
            value={values.phone}
            onChange={handleChange}
          />
          {errors.phone && <span className="donor-error" role="alert">{errors.phone}</span>}
          <div className="dprofile-note">Changing the number needs an SMS code.</div>
        </div>

        {/* ---------- Email (always locked) ---------- */}
        <div className="donor-field">
          <label htmlFor="email">
            Email <span className="dprofile-locked">locked</span>
          </label>
          <input id="email" type="email" value={profile.email} disabled readOnly />
          <div className="dprofile-note">Cannot be changed. Used to log in.</div>
        </div>

        {/* ---------- Blood group (EDITABLE) ---------- */}
        <div className="donor-field">
          <label htmlFor="bloodGroup">Blood group *</label>
          <select
            id="bloodGroup"
            name="bloodGroup"
            value={values.bloodGroup}
            onChange={handleChange}
          >
            <option value="">Select blood group</option>
            {BLOOD_GROUPS.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          {errors.bloodGroup && (
            <span className="donor-error" role="alert">{errors.bloodGroup}</span>
          )}
          <div className="dprofile-note">Self-reported.</div>
        </div>

        {/* ---------- Location (EDITABLE by GPS button) ---------- */}
        <div className="donor-field">
          <label>Location *</label>
          <div className="dprofile-location">
            {newLocation ? (
              <span className="dprofile-ok">
                &#10003; New location captured. Press Save changes to keep it.
              </span>
            ) : profile.hasLocation ? (
              <span className="dprofile-ok">&#10003; Location saved</span>
            ) : (
              <span className="dprofile-warn">No location saved yet</span>
            )}
            <button
              type="button"
              className="donor-secondary-btn"
              onClick={handleUpdateLocation}
              disabled={locating || saving}
            >
              {locating ? "Getting location..." : "Update my location"}
            </button>
          </div>
          {locationError && (
            <span className="donor-error" role="alert">{locationError}</span>
          )}
        </div>

        {/* ---------- Availability (EDITABLE) ---------- */}
        <div className="donor-field">
          <label className="donor-checkbox">
            <input
              type="checkbox"
              name="isAvailable"
              checked={values.isAvailable}
              onChange={handleToggle}
            />
            Availability
          </label>
          <div className="dprofile-note">Off excludes you from new matching.</div>
        </div>

        {/* ---------- Alert consent (EDITABLE) ---------- */}
        <div className="donor-field">
          <label className="donor-checkbox">
            <input
              type="checkbox"
              name="alertConsent"
              checked={values.alertConsent}
              onChange={handleToggle}
            />
            Alert consent
          </label>
          <div className="dprofile-note">Same switch as on Home.</div>
        </div>

        {/* ---------- Alert channels (EDITABLE) ---------- */}
        <div className="donor-field">
          <label>Alert channels</label>
          <div className="dprofile-inline">
            <label className="donor-checkbox">
              <input
                type="checkbox"
                name="smsAlerts"
                checked={values.smsAlerts}
                onChange={handleToggle}
              />{" "}
              SMS
            </label>
            <label className="donor-checkbox">
              <input
                type="checkbox"
                name="emailAlerts"
                checked={values.emailAlerts}
                onChange={handleToggle}
              />{" "}
              Email
            </label>
          </div>
          {errors.channels && (
            <span className="donor-error" role="alert">{errors.channels}</span>
          )}
        </div>

        {/* The invisible CAPTCHA is drawn in this empty box (the donor sees nothing) */}
        <div ref={captchaBoxRef}></div>

        {saveError && <p className="donor-error" role="alert">{saveError}</p>}
        {justSaved && <p className="dprofile-ok" role="status">Your changes were saved.</p>}

        <button type="submit" className="donor-primary-btn" disabled={saving || !hasChanges}>
          {saving ? "Saving..." : "Save changes"}
        </button>
      </form>
    </div>
  );
}

export default DonorProfile;