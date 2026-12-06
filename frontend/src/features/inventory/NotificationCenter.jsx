import { useState, useEffect } from "react";
import { collection, query, where, onSnapshot, doc, updateDoc, writeBatch } from "firebase/firestore";
import { auth, db } from "../../firebase";
import { formatTime } from "./shared";

export default function NotificationCenter({ onNavigate }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all"); // "all" or "unread"

  useEffect(() => {
    if (!auth.currentUser) return;

    const q = query(
      collection(db, "notifications"),
      where("recipientId", "==", auth.currentUser.uid)
    );

    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
      setNotifications(list);
      setLoading(false);
    });

    return () => unsub();
  }, []);

  const unreadCount = notifications.filter(n => !n.read).length;

  const markAllAsRead = async () => {
    try {
      const batch = writeBatch(db);
      notifications.forEach((n) => {
        if (!n.read) {
          batch.update(doc(db, "notifications", n.id), { read: true });
        }
      });
      await batch.commit();
    } catch (err) {
      console.error("Failed to mark all as read", err);
    }
  };

  const handleNotificationClick = async (n) => {
    if (!n.read) {
      try {
        await updateDoc(doc(db, "notifications", n.id), { read: true });
      } catch (err) {
        console.error(err);
      }
    }
    
    // AC: "Opening one leads to the related item"
    if (onNavigate) {
      onNavigate(n.type, n.relatedRequestId);
    } else {
      // Fallback if routing isn't set up yet
      alert(`Navigating to related item for: ${n.type}`);
    }
  };

  if (loading) return <p>Loading notifications...</p>;

  const visibleNotifications = filter === "unread" 
    ? notifications.filter(n => !n.read) 
    : notifications;

  return (
    <section style={{ maxWidth: "700px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <h2>Notification Center</h2>
        {unreadCount > 0 && (
          <button className="bb-btn" onClick={markAllAsRead}>
            Mark all as read
          </button>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "10px", borderBottom: "1px solid var(--color-ink-300)", marginBottom: "16px" }}>
        <button 
          onClick={() => setFilter("all")}
          style={{ padding: "8px 16px", background: "none", border: "none", borderBottom: filter === "all" ? "2px solid var(--color-blue-600)" : "none", fontWeight: filter === "all" ? "bold" : "normal", cursor: "pointer" }}
        >
          All
        </button>
        <button 
          onClick={() => setFilter("unread")}
          style={{ padding: "8px 16px", background: "none", border: "none", borderBottom: filter === "unread" ? "2px solid var(--color-blue-600)" : "none", fontWeight: filter === "unread" ? "bold" : "normal", cursor: "pointer" }}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {visibleNotifications.length === 0 && <p className="bb-hint">You have no {filter} notifications.</p>}
      
      <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
        {visibleNotifications.map((n) => (
          <li 
            key={n.id} 
            style={{ 
              padding: "12px", 
              border: "1px solid var(--color-ink-300)", 
              borderRadius: "8px",
              backgroundColor: n.read ? "transparent" : "var(--color-blue-50)",
              cursor: "pointer"
            }}
            onClick={() => handleNotificationClick(n)}
          >
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
              <strong style={{ color: n.read ? "var(--color-ink-600)" : "var(--color-blue-700)" }}>
                {n.read ? "Read" : "New"}
              </strong>
              <span style={{ fontSize: "12px", color: "var(--color-ink-600)" }}>
                {formatTime(n.createdAt)}
              </span>
            </div>
            <p style={{ margin: 0 }}>{n.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}