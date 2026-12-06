// RequestClosed.jsx
// Screen D04: shown instead of the alert details when the request is
// already Fulfilled or Cancelled. No Accept or Decline here.

import { REQUEST_STATUS } from "./alertConstants";
import "./AlertDetails.css";

function RequestClosed({ status, notice, onBack }) {
  const cancelled = status === REQUEST_STATUS.CANCELLED;

  return (
    <div className="home-page">
      <div className="home-card dalerts-closed">
                {notice && <p className="dalerts-warning" role="alert">&#9888; {notice}</p>}
        <div className="dalerts-closed-icon" aria-hidden="true">
          {cancelled ? "\u2715" : "\u2713"}
        </div>
        <h1 className="home-title">Request Closed</h1>
        <p>
          <strong>{cancelled ? "Request cancelled." : "Request fulfilled."}</strong>
        </p>
        <p>
          {cancelled
            ? "The hospital cancelled this request. No action needed."
            : "Enough donors responded. Thank you!"}
        </p>
        <button type="button" className="dalerts-btn" onClick={onBack}>
          Back to Home
        </button>
      </div>
    </div>
  );
}

export default RequestClosed;