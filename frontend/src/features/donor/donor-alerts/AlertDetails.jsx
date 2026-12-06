// AlertDetails.jsx
// Screen D02: the details of one blood request, plus Accept and Decline.
// Props:
//   item      - { response, request } for this alert (kept live by the parent)
//   onBack    - go back to Home
//   onAccept  - async function(item); it throws if the response could not be saved
//   onDecline - async function(item); same

import { useState } from "react";
import { isRequestActive, timeAgo } from "./alertUtils";
import { REQUEST_STATUS, RESPONSE_STATUS } from "./alertConstants";
import RequestClosed from "./RequestClosed";
import "./AlertDetails.css";

const CLOSED_MEANWHILE = "This request closed while you were responding. Your response was not saved.";
const SAVE_FAILED = "We couldn't save your response. Check your connection and try again.";

function AlertDetails({ item, onBack, onAccept, onDecline }) {
  const [confirming, setConfirming] = useState(false);          // D02.2 panel open?
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [closedMeanwhile, setClosedMeanwhile] = useState(null); // status it had when it closed

  // Runs Accept or Decline and deals with what can go wrong.
  // On success the parent leaves this screen.
  async function respond(action) {
    setSaving(true);
    setError("");
    try {
      await action(item);
    } catch (err) {
      console.error("Response failed:", err);
      if (err?.code === "request-closed") {
        setClosedMeanwhile(err.status || REQUEST_STATUS.FULFILLED);
      } else if (err?.code === "already-answered") {
        setConfirming(false); // the live data will show the real response status
      } else {
        setConfirming(false);
        setError(SAVE_FAILED); // Accept and Decline stay available
      }
    } finally {
      setSaving(false);
    }
  }

  // The alert vanished (for example the request document was deleted)
  if (!item) {
    return (
      <div className="home-page">
        <div className="home-card">
          <button type="button" className="dalerts-link" onClick={onBack}>
            &larr; Back to Home
          </button>
          <p>This alert is no longer available.</p>
        </div>
      </div>
    );
  }

  const { request, response } = item;

  // D04: Fulfilled or Cancelled, either seen live or discovered while saving
  const closedStatus =
    closedMeanwhile ?? (isRequestActive(request.status) ? null : request.status);
  if (closedStatus) {
    return (
      <RequestClosed
        status={closedStatus}
        notice={closedMeanwhile ? CLOSED_MEANWHILE : undefined}
        onBack={onBack}
      />
    );
  }

  const urgency = request.urgency || "";
  const units = request.unitsNeeded;
  const unitWord = units === 1 ? "unit" : "units";
  const posted = timeAgo(request.createdAt);
  const distance =
    typeof response.distanceKm === "number" ? `${response.distanceKm.toFixed(1)} km` : "\u2014";
  const canRespond =
    response.status === RESPONSE_STATUS.AWAITING || response.status === RESPONSE_STATUS.NOT_REACHED;

  return (
    <div className="home-page">
      <div className="home-card">
        <button type="button" className="dalerts-link" onClick={onBack}>
          &larr; Back to Home
        </button>

        <h1 className="home-title">Blood request</h1>

        <div>
          <span className={`dalerts-badge dalerts-${urgency.toLowerCase()}`}>
            {urgency.toUpperCase()}
          </span>
          {posted && <span className="dalerts-posted">Posted {posted}</span>}
        </div>

        <h2 className="home-heading">
          {request.bloodGroup} {units} {unitWord} needed
        </h2>

        <dl className="dalerts-facts">
          <dt>Hospital</dt>
          <dd>{request.hospitalName || "\u2014"}</dd>
          <dt>Distance</dt>
          <dd>{distance}</dd>
          <dt>Request status</dt>
          <dd>{request.status}</dd>
          <dt>Your response</dt>
          <dd>{response.status}</dd>
        </dl>

        <p className="dalerts-note">
          If you accept, {request.hospitalName || "the hospital"} will see your first name, phone,
          email, distance and map pin. You can withdraw while the request is open.
        </p>

        {!canRespond ? (
          <p className="dalerts-note">You have already responded to this request.</p>
        ) : confirming ? (
          // D02.2: confirmation
          <div className="dalerts-confirm">
            <h2 className="home-heading">Accept this request?</h2>
            <p>
              {request.hospitalName || "The hospital"} needs {units} {unitWord} of{" "}
              {request.bloodGroup}. After you confirm, you will see directions to the hospital. The
              hospital will see your first name, phone, email, distance and map pin.
            </p>
            <div className="dalerts-actions">
              <button
                type="button"
                className="dalerts-btn"
                disabled={saving}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="dalerts-btn dalerts-btn-primary"
                disabled={saving}
                onClick={() => respond(onAccept)}
              >
                {saving ? "Saving..." : "Confirm and accept"}
              </button>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <p className="dalerts-warning" role="alert">&#9888; {error}</p>
            )}
            <div className="dalerts-actions">
              <button
                type="button"
                className="dalerts-btn dalerts-btn-primary"
                disabled={!onAccept || saving}
                onClick={() => {
                  setError("");
                  setConfirming(true);
                }}
              >
                Accept
              </button>
              {/* Decline saves at once (no confirmation) and opens D03 */}
              <button
                type="button"
                className="dalerts-btn"
                disabled={!onDecline || saving}
                onClick={() => respond(onDecline)}
              >
                {saving ? "Saving..." : "Decline"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default AlertDetails;