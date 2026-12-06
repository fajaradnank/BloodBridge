// DonorShell.jsx
// The frame around every logged-in donor screen (wireframes: left sidebar).
// It draws the sidebar and shows the current screen (children) beside it.
//
// Props:
//   active     - which screen is open now: "D01" (Home) or "D06" (Profile)
//   onNavigate - function from App.jsx; we call it with the screen id
//   onLogout   - function from App.jsx that logs the donor out
//   children   - the screen to show (DonorHome or DonorProfile)

import "./DonorShell.css";
import { auth, db } from "../../firebase";
const MENU = [
  { id: "D01", label: "Home" },
  { id: "D06", label: "Profile" },
];

function DonorShell({ active, onNavigate, onLogout, children }) {
  return (
    <div className="dshell">
      <aside className="dshell-sidebar" aria-label="Donor menu">
        <div className="dshell-brand">BloodBridge</div>

        <nav className="dshell-nav">
          {MENU.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`dshell-item ${active === item.id ? "is-active" : ""}`}
              aria-current={active === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}

          {/* Notifications (screen S08) is not built yet, so it is switched off */}
          <button type="button" className="dshell-item" disabled title="Coming soon">
            Notifications
          </button>

          <button type="button" className="dshell-item dshell-logout" onClick={onLogout}>
            Log out
          </button>
        </nav>
      </aside>

      <div className="dshell-main">{children}</div>
    </div>
  );
}

export default DonorShell;