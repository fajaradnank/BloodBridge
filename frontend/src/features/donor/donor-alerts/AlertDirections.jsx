// AlertDirections.jsx
// Screen D05: directions to the hospital after the donor accepted, plus Withdraw.
// Props:
//   item       - { response, request } (kept live by the parent)
//   onBack     - go back to Home
//   onWithdraw - async function(item); it throws if the withdrawal could not be saved

import { useState } from "react";
import { isRequestActive } from "./alertUtils";
import { REQUEST_STATUS, RESPONSE_STATUS } from "./alertConstants";
import { buildDirectionsUrl } from "./directionsUrl";
import RequestClosed from "./RequestClosed";
import "./AlertDetails.css";

const CLOSED_MEANWHILE = "This request closed while you were responding. Your response was not saved.";
const SAVE_FAILED = "We couldn't save your response. Try again.";

function AlertDirections({ item, onBack, onWithdraw }) {
  const [confirming, setConfirming] = useState(false);          // D05.4 panel open?
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [closedMeanwhile, setClosedMeanwhile] = useState(null);

  async function withdraw() {
    setSaving(true);
    setError("");
    try {
      await onWithdraw(item); // on success the parent leaves this screen
    } catch (err) {
      console.error("Withdraw failed:", err);
      if (err?.code === "request-closed") {
        setClosedMeanwhile(err.status || REQUEST_STATUS.FULFILLED);
      } else {
        setConfirming(false);
        setError(SAVE_FAILED);
      }
    } finally {
      setSaving(false);
    }
  }

  const backLink = (
    <button type="button" className="dalerts-link" onClick={onBack}>
      &larr; Back to Home
    </button>
  );

  if (!item) {
    return (
      <div className="home-page">
        <div className="home-card">
          {backLink}
          <p>This alert is no longer available.</p>
        </div>
      </div>
    );
  }

  const { request, response } = item;

  // D04: Fulfilled or Cancelled (live, or discovered while saving). Directions and
  // Withdraw are removed.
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

  // Only an accepted response has directions.
  if (response.status !== RESPONSE_STATUS.ACCEPTED) {
    // Just accepted, and the live data has not caught up yet
    const catchingUp =
      response.status === RESPONSE_STATUS.AWAITING || response.status === RESPONSE_STATUS.NOT_REACHED;
    return (
      <div className="home-page">
        <div className="home-card">
          {backLink}
          <p>{catchingUp ? "Loading..." : "You are not currently accepted on this request."}</p>
        </div>
      </div>
    );
  }

  const units = request.unitsNeeded;
  const distance =
    typeof response.distanceKm === "number" ? `${response.distanceKm.toFixed(1)} km` : "\u2014";
  const mapUrl = buildDirectionsUrl(request);
  const hospital = request.hospitalName || "the hospital";

  return (
    <div className="home-page">
      <div className="home-card">
        {backLink}

        <h1 className="home-title">Directions</h1>
        <h2 className="home-heading">{request.hospitalName || "\u2014"}</h2>
        <p className="dalerts-note">You accepted this request</p>

        <dl className="dalerts-facts">
          <dt>Hospital</dt>
          <dd>{request.hospitalName || "\u2014"}</dd>
          <dt>Blood group needed</dt>
          <dd>
            {request.bloodGroup} {"\u00b7"} {units} {units === 1 ? "unit" : "units"}
          </dd>
          <dt>Distance</dt>
          <dd>{distance}</dd>
          <dt>Travel time</dt>
          <dd>{"\u2014"}</dd>
        </dl>

        {error && <p className="dalerts-warning" role="alert">&#9888; {error}</p>}

        {confirming ? (
          // D05.4: confirm withdrawal
          <div className="dalerts-confirm">
            <h2 className="home-heading">Withdraw from this request?</h2>
            <p>
              {hospital} will see Withdrawn and will be notified. Your phone, email, distance and
              map pin are hidden again.
            </p>
            <div className="dalerts-actions">
              <button
                type="button"
                className="dalerts-btn"
                disabled={saving}
                onClick={() => setConfirming(false)}
              >
                Keep my acceptance
              </button>
              <button
                type="button"
                className="dalerts-btn dalerts-btn-primary"
                disabled={saving}
                onClick={withdraw}
              >
                {saving ? "Saving..." : "Withdraw"}
              </button>
            </div>
          </div>
        ) : (
          <div className="dalerts-actions">
            {mapUrl ? (
              <a
                className="dalerts-btn dalerts-btn-primary dalerts-linkbtn"
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open directions in map app
              </a>
            ) : (
              <p className="dalerts-note">The hospital's location is not available.</p>
            )}
            <button
              type="button"
              className="dalerts-btn"
              onClick={() => {
                setError("");
                setConfirming(true);
              }}
            >
              Withdraw
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default AlertDirections;