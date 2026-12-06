// DeclineConfirmation.jsx
// Screen D03: "Request Declined". The decline is ALREADY saved when this appears.
// The donor may now pick an optional reason. Back to Home saves it if chosen.
// Props:
//   item         - the { response, request } that was declined
//   onSaveReason - async function(item, reasonText); throws if it could not save
//   onDone       - leave this screen and go back to Home

import { useState } from "react";
import { DECLINE_REASONS } from "./alertConstants";
import { buildDeclineReason, REASON_MAX_LENGTH } from "./declineReason";
import "./AlertDetails.css";

function DeclineConfirmation({ item, onSaveReason, onDone }) {
  const [choice, setChoice] = useState("");
  const [otherText, setOtherText] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function saveAndLeave() {
    const reason = buildDeclineReason(choice, otherText);

    // D03.3: no reason chosen, so there is nothing to save
    if (!reason) {
      onDone();
      return;
    }

    setSaving(true);
    setFailed(false);
    try {
      await onSaveReason(item, reason);
      onDone();
    } catch (err) {
      console.error("Could not save the decline reason:", err);
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <div className="home-page">
      <div className="home-card dalerts-closed">
        <div className="dalerts-closed-icon" aria-hidden="true">{"\u2715"}</div>
        <h1 className="home-title">Request Declined</h1>
        <p>No problem. Thank you for letting us know.</p>

        <fieldset className="dalerts-reasons">
          <legend>Reason (optional)</legend>
          {DECLINE_REASONS.map((reason) => (
            <label key={reason}>
              <input
                type="radio"
                name="reason"
                value={reason}
                checked={choice === reason}
                onChange={() => setChoice(reason)}
                disabled={saving}
              />{" "}
              {reason}
            </label>
          ))}

          {/* D03.2: the text box appears only when Other is chosen */}
          {choice === "Other" && (
            <>
              <label htmlFor="otherReason" className="dalerts-other-label">
                Type your reason
              </label>
              <input
                id="otherReason"
                type="text"
                className="dalerts-other"
                maxLength={REASON_MAX_LENGTH}
                value={otherText}
                onChange={(e) => setOtherText(e.target.value)}
                disabled={saving}
              />
            </>
          )}
        </fieldset>

        {failed && (
          <p className="dalerts-warning" role="alert">
            &#9888; We couldn't save your reason. Your decline was recorded.
          </p>
        )}

        <div className="dalerts-actions">
          <button
            type="button"
            className="dalerts-btn dalerts-btn-primary"
            disabled={saving}
            onClick={saveAndLeave}
          >
            {saving ? "Saving..." : failed ? "Try again" : "Back to Home"}
          </button>
          {failed && (
            <button type="button" className="dalerts-btn" onClick={onDone}>
              Back to Home
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default DeclineConfirmation;