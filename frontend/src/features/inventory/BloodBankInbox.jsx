// FR16 (B02) with the incoming request list from FR13.2 (B01)
import { useState } from "react";
import { callApi, formatTime, statusOf, timeLeft, useRequests } from "./shared";

const RANK = { Critical: 0, Urgent: 1, Routine: 2 };

export default function BloodBankInbox({ orgId }) {
  const { requests, error, now } = useRequests("bloodBankId", orgId);
  const [openId, setOpenId] = useState(null);

  if (error) return <p className="bb-error" role="alert">{error}</p>;
  if (!requests) return <p>Loading requests...</p>;

  const open = requests.find((r) => r.id === openId);
  if (open) return <IncomingRequest key={open.id} r={open} now={now} onBack={() => setOpenId(null)} />;

  const pending = requests
    .filter((r) => statusOf(r, now) === "Pending")
    .sort((a, b) => RANK[a.urgency] - RANK[b.urgency] || a.expiresAt.toMillis() - b.expiresAt.toMillis());
  const closed = requests.filter((r) => statusOf(r, now) !== "Pending");

  return (
    <section>
      <h2>Pending incoming requests ({pending.length})</h2>
      {!pending.length && <p className="bb-hint">No pending requests.</p>}
      {!!requests.length && (
        <div className="bb-table-wrap">
          <table className="bb-table">
            <thead>
              <tr><th>Group</th><th>Units</th><th>Requesting hospital</th><th>Urgency</th><th>Time remaining</th><th>Action / status</th></tr>
            </thead>
            <tbody>
              {[...pending, ...closed].map((r) => {
                const status = statusOf(r, now);
                return (
                  <tr key={r.id} className={status === "Pending" ? "" : "bb-muted"}>
                    <td>{r.bloodGroup}</td>
                    <td>{r.units}</td>
                    <td>{r.hospitalName}</td>
                    <td>{r.urgency}</td>
                    <td>{status === "Pending" ? timeLeft(r, now) : "—"}</td>
                    <td>
                      {status === "Pending"
                        ? <button type="button" className="bb-btn" onClick={() => setOpenId(r.id)}>Open</button>
                        : status}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function IncomingRequest({ r, now, onBack }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const status = statusOf(r, now);

  async function decide(decision) {
    setBusy(true);
    setError("");
    try {
      await callApi("decide", { requestId: r.id, decision });
    } catch (err) {
      setError(err.code === "changed" ? err.message : "Could not save your decision. Please try again.");
    }
    setBusy(false);
  }

  return (
    <section>
      <button type="button" className="bb-link" onClick={onBack}>&lt; Back</button>
      <h2>Request from {r.hospitalName}</h2>
      {error && <p className="bb-error" role="alert">{error}</p>}
      <dl className="bb-details">
        <dt>Blood group</dt><dd>{r.bloodGroup}</dd>
        <dt>Units</dt><dd>{r.units}</dd>
        <dt>Urgency</dt><dd>{r.urgency}</dd>
        <dt>Sent</dt><dd>{formatTime(r.sentAt)}</dd>
        {status === "Pending" ? (
          <><dt>Time left</dt><dd>{timeLeft(r, now)} (30-minute window)</dd></>
        ) : (
          <>
            <dt>Status</dt>
            <dd>{status}{["Confirmed", "Declined"].includes(status) && ` at ${formatTime(r.decidedAt)}`}</dd>
          </>
        )}
      </dl>
      {status === "Confirmed" && <p className="bb-ok">Please update your stock in Inventory.</p>}
      {status === "Pending" && (
        <div className="bb-row">
          <button type="button" className="bb-btn bb-primary" disabled={busy} onClick={() => decide("Confirmed")}>Confirm</button>
          <button type="button" className="bb-btn" disabled={busy} onClick={() => decide("Declined")}>Decline</button>
        </div>
      )}
    </section>
  );
}
