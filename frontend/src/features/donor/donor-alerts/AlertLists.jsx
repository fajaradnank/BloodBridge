// AlertLists.jsx
// The two lists on Donor Home (wireframe D01):
//   "Alerts needing a response (n)" and "Accepted alerts".
// Props:
//   alerts       - { loading, error, items, retry } supplied by DonorHome
//   onView       - called with an item when the donor presses View
//   onDirections - called with an item when the donor presses Directions (Step 6)

import { useEffect, useState } from "react";
import { needsResponse, isAcceptedAlert, sortAlerts, timeAgo, formatDistance } from "./alertUtils";
import "./AlertLists.css";

function AlertCard({ item, now, actionLabel, onAction }) {
  const { request, response } = item;
  const urgency = request.urgency || "";
  const units = request.unitsNeeded;
  const posted = timeAgo(request.createdAt, now);

  // "Sunrise Hospital · 4.2 km away · posted 12 min ago" (empty parts are skipped)
  const details = [
    request.hospitalName,
    formatDistance(response.distanceKm),
    posted ? `posted ${posted}` : "",
  ]
    .filter(Boolean)
    .join(" \u00b7 ");

  return (
    <div className="dalerts-card">
      <div className="dalerts-card-text">
        <div>
          <span className={`dalerts-badge dalerts-${urgency.toLowerCase()}`}>
            {urgency.toUpperCase()}
          </span>
          <strong className="dalerts-title">
            {request.bloodGroup} {units} {units === 1 ? "unit" : "units"}
          </strong>
        </div>
        <div className="dalerts-details">{details}</div>
      </div>
      <button
        type="button"
        className="dalerts-btn"
        disabled={!onAction}
        onClick={() => onAction(item)}
      >
        {actionLabel}
      </button>
    </div>
  );
}

function AlertLists({ alerts, onView, onDirections }) {
  const { loading, error, items, retry } = alerts; // data comes from the parent

  // Re-draw once a minute so "12 min ago" keeps counting up
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // D01.4: alerts could not load
  if (error) {
    return (
      <div className="dalerts-error" role="alert">
        <p>&#9888; We couldn't load your alerts. Check your connection and try again.</p>
        <button type="button" className="dalerts-btn" onClick={retry}>Try again</button>
      </div>
    );
  }

  if (loading) return <p className="dalerts-loading">Loading your alerts...</p>;

  const needing = sortAlerts(items.filter(needsResponse));
  const accepted = sortAlerts(items.filter(isAcceptedAlert));

  return (
    <>
      <section>
        <h2 className="home-heading">Alerts needing a response ({needing.length})</h2>
        {needing.length === 0 ? (
          <div className="home-empty">
            <p>No alerts need your response right now.</p>
          </div>
        ) : (
          needing.map((item) => (
            <AlertCard
              key={item.response.id}
              item={item}
              now={now}
              actionLabel="View"
              onAction={onView}
            />
          ))
        )}
      </section>

      <section>
        <h2 className="home-heading">Accepted alerts</h2>
        {accepted.length === 0 ? (
          <div className="home-empty">
            <p>You have not accepted any active requests.</p>
          </div>
        ) : (
          accepted.map((item) => (
            <AlertCard
              key={item.response.id}
              item={item}
              now={now}
              actionLabel="Directions"
              onAction={onDirections}
            />
          ))
        )}
      </section>
    </>
  );
}

export default AlertLists;