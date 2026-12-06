import { useState } from "react";
import InventoryManager from "./InventoryManager";
import NearbyStock from "./NearbyStock";
import CreateBBRequest from "./CreateBBRequest";
import HospitalRequestsList from "./HospitalRequestsList";
import BloodBankInbox from "./BloodBankInbox";
import NotificationCenter from "./NotificationCenter";
import Dashboard from "./Dashboard"; // <-- Make sure Dashboard.jsx is in this folder too!
import OrganizationProfile from "../profile/OrganizationProfile";
import "./inventory.css";
import EmergencyRequestForm from "../requests/EmergencyRequestForm";

export default function StaffWorkspace({ org, isBloodBank, onLogout }) {
  // In StaffWorkspace.jsx
const tabs = isBloodBank
  ? [["dashboard", "Dashboard"], ["inbox", "Incoming requests"], ["inventory", "Inventory"], ["profile", "Profile"], ["notifications", "Notifications"]]
  : [["dashboard", "Dashboard"], ["emergency", "Emergency Request"], ["stock", "Blood banks"], ["requests", "Blood bank requests"], ["inventory", "Inventory"], ["profile", "Organization Profile"], ["notifications", "Notifications"]];

  const [tab, setTab] = useState("dashboard");
  const [draft, setDraft] = useState(null);
  const [openId, setOpenId] = useState(null);

  function go(next) {
    setTab(next);
    setDraft(null);
    setOpenId(null);
  }

  function handleNotificationNavigate(type, requestId) {
    if (type === "bloodBankRequestSent") {
      go("inbox");
    } else if (type === "bloodBankRequestDecided" || type === "bloodBankRequestExpired") {
      setTab("requests"); 
      setDraft(null); 
      setOpenId(requestId);
    }
  }

  return (
    <div className="bb-shell">
      <header className="bb-header">
        <strong>BloodBridge</strong>
        <span>{org.name}</span>
      </header>
      <nav className="bb-nav">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => go(key)}>
            {label}
          </button>
        ))}
        <button type="button" onClick={onLogout}>Log out</button>
      </nav>
      <main className="bb-main">
        {tab === "dashboard" && <Dashboard orgId={org.id} isBloodBank={isBloodBank} />}
        
        {tab === "profile" && (
           <OrganizationProfile variant={isBloodBank ? "bloodbank" : "hospital"} orgId={org.id} />
        )}


        {tab === "inventory" && <InventoryManager orgId={org.id} isBloodBank={isBloodBank} />}
        {tab === "notifications" && <NotificationCenter onNavigate={handleNotificationNavigate} />}
        
        {isBloodBank && tab === "inbox" && <BloodBankInbox orgId={org.id} />}
        
        {!isBloodBank && tab === "stock" && (
          <NearbyStock onRequest={(prefill) => { setTab("requests"); setDraft(prefill); setOpenId(null); }} />
        )}
        {!isBloodBank && tab === "emergency" && <EmergencyRequestForm orgProfile={org} />}
        
        {!isBloodBank && tab === "requests" && (
          <>
            <div className="bb-row">
              <button type="button" className="bb-btn" aria-pressed={!!draft} onClick={() => { setDraft({}); setOpenId(null); }}>New request</button>
              <button type="button" className="bb-btn" aria-pressed={!draft} onClick={() => { setDraft(null); setOpenId(null); }}>All requests</button>
            </div>
            {draft ? (
              <CreateBBRequest initial={draft} onSent={(ids) => { setDraft(null); setOpenId(ids.length === 1 ? ids[0] : null); }} />
            ) : (
              <HospitalRequestsList orgId={org.id} openId={openId} onOpen={setOpenId} />
            )}
          </>
        )}
      </main>
    </div>
  );
}