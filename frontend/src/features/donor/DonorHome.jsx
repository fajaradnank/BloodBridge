// =====================================================================
// DonorHome.jsx
// Screen   : D01 - Donor home (wireframe D01)
// FR4 part : Availability and Alert consent switches (saved at once)
// =====================================================================

import { useState } from "react";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../../firebase"
import "./DonorHome.css";
import "./DonorHomeSwitches.css";
import AlertLists from "./donor-alerts/AlertLists"; 

// name: the donor's name, passed in from App.jsx
// profile: the donor's saved data held by App.jsx (may be missing)
// onProfileChange: called after a switch is saved, so App.jsx stays up to date
function DonorHome({ name, profile, onProfileChange }) {
  const [saving, setSaving] = useState(false);
  const [switchError, setSwitchError] = useState("");

  const sms = profile?.smsAlerts === true;
  const emailOn = profile?.emailAlerts === true;
  const isAvailable = profile?.isAvailable === true;
  // Older donors have no alertConsent field: treat consent as On if any channel is on
  const alertConsent = profile?.alertConsent ?? (sms || emailOn);

  // Saves ONE switch change straight away.
  // If it fails the switch stays as it was (it is driven by the saved profile).
  async function saveSwitch(changes) {
    setSwitchError("");
    setSaving(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("not-signed-in");
      // Firestore queues writes while offline instead of failing, so check first.
      if (!navigator.onLine) throw new Error("offline");

      await updateDoc(doc(db, "users", user.uid), {
        ...changes,
        updatedAt: serverTimestamp(),
      });
      if (onProfileChange) onProfileChange(changes);
    } catch (err) {
      console.error("Switch save failed:", err);
      setSwitchError("We couldn't save your change. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function handleAvailability(event) {
    saveSwitch({ isAvailable: event.target.checked });
  }

  function handleConsent(event) {
    const checked = event.target.checked;
    const changes = { alertConsent: checked };
    // Same rule as the Profile screen: consent On needs at least one channel On,
    // so if both are Off we switch both on (the defaults).
    if (checked && !sms && !emailOn) {
      changes.smsAlerts = true;
      changes.emailAlerts = true;
    }
    saveSwitch(changes);
  }

  return (
    <div className="home-page">
      <div className="home-card">
        <h1 className="home-title">Hi {name},</h1>
        <p className="home-welcome">Your donor account is ready.</p>

        {/* Switches only appear when we have the donor's profile */}
        {profile && (
          <>
            {/* D01.3: warning while consent is off */}
            {!alertConsent && (
              <div className="dhome-banner" role="status">
                &#9888; Alert consent is off. You will not be matched or alerted for new
                requests. Switch it on to receive alerts.
              </div>
            )}

            <div className="dhome-switches">
              <label className="dhome-switch">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={handleAvailability}
                  disabled={saving}
                />
                <span>
                  Available to donate
                  <small>Off = you are left out of matching</small>
                </span>
              </label>

              <label className="dhome-switch">
                <input
                  type="checkbox"
                  checked={alertConsent}
                  onChange={handleConsent}
                  disabled={saving}
                />
                <span>
                  Alert consent
                  <small>Off = no alerts at all</small>
                </span>
              </label>
            </div>

            {switchError && (
              <p className="dhome-error" role="alert">&#9888; {switchError}</p>
            )}
          </>
        )}

        {/* Section: alerts that need an answer (empty for a brand new donor) */}
        <h2 className="home-heading">Alerts needing a response (0)</h2>
        <div className="home-empty">
          <strong>No alerts right now</strong>
          <p>We will let you know if someone nearby needs your blood group.</p>
        </div>

        <h2 className="home-heading">Accepted alerts (0)</h2>
      </div>
    </div>
  );
}

export default DonorHome;