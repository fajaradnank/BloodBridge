// FR15.1 and FR15.2 (H08 list, H10 status)
import { useState } from "react";
import { callApi, formatTime, statusOf, timeLeft, useRequests } from "./shared";

export default function HospitalRequestsList({ orgId, openId, onOpen }) {
  const { requests, error, now } = useRequests("hospitalId", orgId);

  if (error) return <p className="bb-error" role="alert">{error}</p>;
  if (!requests) return <p>Loading requests...</p>;

  const open = requests.find((r) => r.id === openId);
  if (open) return <RequestStatus key={open.id} r={open} now={now} onBack={() => onOpen(null)} />;

  if (!requests.length) {
    return <p className="bb-hint">No blood bank requests yet. Requests you send from Nearby blood bank stock appear here.</p>;
  }

  return (
    <section>
      <h2>Blood bank requests</h2>
      <div className="bb-table-wrap">
        <table className="bb-table">
          <thead>
            <tr><th>Request</th><th>Blood bank</th><th>Group</th><th>Units</th><th>Urgency</th><th>Status</th><th>Sent</th><th>Time</th><th></th></tr>
          </thead>
          <tbody>
            {requests.map((r) => {
              const status = statusOf(r, now);
              return (
                <tr key={r.id}>
                  <td>{r.requestNumber}</td>
                  <td>{r.bloodBankName}</td>
                  <td>{r.bloodGroup}</td>
                  <td>{r.units}</td>
                  <td>{r.urgency}</td>
                  <td>{status}</td>
                  <td>{formatTime(r.sentAt)}</td>
                  <td>
                    {status === "Pending" ? timeLeft(r, now) : formatTime(status === "Expired" ? r.expiresAt : r.decidedAt)}
                  </td>
                  <td><button type="button" className="bb-btn" onClick={() => onOpen(r.id)}>Open</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RequestStatus({ r, now, onBack }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const status = statusOf(r, now);

  async function cancel() {
    if (!window.confirm("Cancel this request?")) return;
    setBusy(true);
    setMessage("");
    try {
      await callApi("cancel", { requestId: r.id });
    } catch (err) {
      setMessage(
        err.code === "changed"
          ? `Changed meanwhile: This request was already ${err.currentStatus}, so it could not be cancelled.`
          : "We couldn't cancel the request. Try again."
      );
    }
    setBusy(false);
  }

  const note = {
    Confirmed: `Confirmed at ${formatTime(r.decidedAt)}. Stock is not changed automatically. Update your own inventory when blood arrives.`,
    Declined: `Declined at ${formatTime(r.decidedAt)}. You can send a request to another blood bank.`,
    Expired: "No response in 30 minutes. This request can no longer be confirmed or declined.",
    Cancelled: `You cancelled this request at ${formatTime(r.decidedAt)}.`,
  }[status];

  return (
    <section>
      <button type="button" className="bb-link" onClick={onBack}>&lt; All requests</button>
      <h2>Request to {r.bloodBankName}</h2>
      {message && <p className="bb-error" role="alert">{message}</p>}
      <dl className="bb-details">
        <dt>Status</dt><dd>{status}</dd>
        <dt>Request no.</dt><dd>{r.requestNumber}</dd>
        <dt>Blood group</dt><dd>{r.bloodGroup}</dd>
        <dt>Units</dt><dd>{r.units}</dd>
        <dt>Urgency</dt><dd>{r.urgency}</dd>
        <dt>Sent</dt><dd>{formatTime(r.sentAt)}</dd>
        {status === "Pending" && (<><dt>Time</dt><dd>{timeLeft(r, now)} (30-minute window)</dd></>)}
      </dl>
      {note && <p className="bb-hint">{note}</p>}
      {status === "Pending" && (
        <button type="button" className="bb-btn" disabled={busy} onClick={cancel}>Cancel request</button>
      )}
    </section>
  );
}
