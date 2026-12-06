import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { formatTime, statusOf } from "./shared";

export default function Dashboard({ orgId, isBloodBank, onNavigate }) {
  const [stats, setStats] = useState({ active: 0, donors: 0, pendingBB: 0, stock: 0 });
  const [emergencyRequests, setEmergencyRequests] = useState([]);
  const [bbRequests, setBbRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!orgId) return;

    // 1. Fetch Blood Bank Requests (for both roles)
    const qBB = query(
      collection(db, "bloodBankRequests"),
      where(isBloodBank ? "bloodBankId" : "hospitalId", "==", orgId)
    );
    const unsubBB = onSnapshot(qBB, (snap) => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setBbRequests(list);
      
      const pending = list.filter(r => r.status === "Pending").length;
      setStats(prev => ({ ...prev, pendingBB: pending }));
      setLoading(false);
    });

    // 2. Fetch Emergency Requests (Hospital only)
    let unsubEmerg = () => {};
    if (!isBloodBank) {
      const qEmerg = query(collection(db, "emergencyRequests"), where("hospitalId", "==", orgId));
      unsubEmerg = onSnapshot(qEmerg, (snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        // Sort newest first
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setEmergencyRequests(list);
        
        const active = list.filter(r => ["Open", "Partially Fulfilled"].includes(r.status)).length;
        // Mock donor accepted count for now (since matching is a future sprint)
        setStats(prev => ({ ...prev, active, donors: 0 }));
      });
    }

    // 3. Fetch Inventory Summary (Blood Bank only)
    let unsubInv = () => {};
    if (isBloodBank) {
      unsubInv = onSnapshot(doc(db, "inventory", orgId), (snap) => {
        if (snap.exists()) {
          const units = snap.data().units || {};
          const total = Object.values(units).reduce((sum, val) => sum + val, 0);
          setStats(prev => ({ ...prev, stock: total }));
        }
      });
    }

    return () => { unsubBB(); unsubEmerg(); unsubInv(); };
  }, [orgId, isBloodBank]);

  if (loading) return <p>Loading dashboard...</p>;

  return (
    <div style={{ padding: "20px", maxWidth: "1000px" }}>
      <h1 style={{ marginBottom: "20px" }}>{isBloodBank ? "Blood Bank Dashboard" : "Hospital Dashboard"}</h1>

      {/* Summary Cards */}
      <div style={{ display: "flex", gap: "20px", marginBottom: "30px" }}>
        {isBloodBank ? (
          <>
            <StatCard label="Pending Incoming Requests" value={stats.pendingBB} />
            <StatCard label="Total Units in Stock" value={stats.stock} />
          </>
        ) : (
          <>
            <StatCard label="Active Requests" value={stats.active} />
            <StatCard label="Donors Accepted" value={stats.donors} />
            <StatCard label="Blood Bank Requests Pending" value={stats.pendingBB} />
          </>
        )}
      </div>

      {/* Recent Requests Table */}
      <div style={{ border: "1px solid var(--color-ink-300)", borderRadius: "8px", padding: "16px" }}>
        <h2 style={{ fontSize: "18px", marginBottom: "16px" }}>
          {isBloodBank ? "Recent Blood Bank Requests" : "Recent Emergency Requests"}
        </h2>
        
        {isBloodBank ? (
          bbRequests.length === 0 ? <p className="bb-hint">No recent requests.</p> : (
            <table style={{ width: "100%", textAlign: "left", borderCollapse: "collapse" }}>
              <thead><tr style={{ borderBottom: "1px solid #ccc" }}><th>Hospital</th><th>Group</th><th>Units</th><th>Status</th></tr></thead>
              <tbody>
                {bbRequests.slice(0, 5).map(r => (
                  <tr key={r.id} style={{ borderBottom: "1px solid #eee" }}>
                    <td style={{ padding: "8px 0" }}>{r.hospitalName}</td>
                    <td>{r.bloodGroup}</td>
                    <td>{r.units}</td>
                    <td>{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          emergencyRequests.length === 0 ? <p className="bb-hint">No emergency requests yet. Click '+ New Request' to create one.</p> : (
            <table style={{ width: "100%", textAlign: "left", borderCollapse: "collapse" }}>
              <thead><tr style={{ borderBottom: "1px solid #ccc" }}><th>Request</th><th>Group</th><th>Units</th><th>Urgency</th><th>Status</th></tr></thead>
              <tbody>
                {emergencyRequests.slice(0, 5).map(r => (
                  <tr key={r.id} style={{ borderBottom: "1px solid #eee" }}>
                    <td style={{ padding: "8px 0" }}>{r.requestNumber || r.id.slice(0,6)}</td>
                    <td>{r.bloodGroup}</td>
                    <td>{r.unitsNeeded}</td>
                    <td>{r.urgency}</td>
                    <td>{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div style={{ flex: 1, padding: "20px", border: "1px solid var(--color-ink-300)", borderRadius: "8px", background: "#fff" }}>
      <h3 style={{ fontSize: "32px", margin: "0 0 8px 0", color: "var(--color-blue-600)" }}>{value}</h3>
      <p style={{ margin: 0, color: "var(--color-ink-600)", fontSize: "14px" }}>{label}</p>
    </div>
  );
}