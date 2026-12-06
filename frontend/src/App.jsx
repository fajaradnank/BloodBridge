import { useState, useEffect } from "react";
import { doc, getDoc, onSnapshot, collection, query, where, getDocs, updateDoc } from "firebase/firestore";
import { signOut } from "firebase/auth";

// --- PAGES & COMPONENTS ---
import S01Landing from "./S01Landing";
import Login from "./Login";
import ForgotPassword from "./ForgotPassword";
import ResetPassword from "./ResetPassword";
import AdminPage from "./admin/AdminPage";
import OrgApp from "./OrgApp";
import LockedDashboard from "./features/auth/LockedDashboard";
import OrgRegistrationStatus from "./OrgRegistrationStatus";

// --- DONOR FILES (From your friend) ---
import DonorShell from "./features/donor/DonorShell";
import DonorHome from "./features/donor/DonorHome";
import DonorProfile from "./features/donor/DonorProfile";
import DonorRegistration from "./features/donor/DonorRegistration"; 

import StaffWorkspace from "./features/inventory/StaffWorkspace"; 

// --- FIX: Added db here ---
import { auth, db } from "./firebase"; 
import "./styles/tokens.css";
import "./Login.css";

const ROLE_DESTINATIONS = {
  donor: "D01",
  hospitalstaff: "H01",
  hospitaladmin: "HA01",
  platformadmin: "A01",
  bloodbankstaff: "B01",
};

const ALLOWED_SCREENS = {
  donor: ["D01", "D06"],
  hospitaladmin: ["HA01", "H01"],
  hospitalstaff: ["H01"],
  bloodbankstaff: ["B01"],
  platformadmin: ["A01"],
};

const ORG_ROLES = ["hospitaladmin", "hospitalstaff", "bloodbankstaff"];

function normalizeRole(role = "") { return String(role).toLowerCase().replace(/[\s_-]/g, ""); }
function isBloodBankType(type = "") { return String(type).toLowerCase().replace(/[\s_-]/g, "").includes("bloodbank"); }
function isApproved(org) { return String(org?.status || "").trim().toLowerCase() === "approved"; }
function canAccess(role, screen) { return !!ALLOWED_SCREENS[role]?.includes(screen); }

async function findOrganisation(user) {
  if (!user) return null;
  const byId = await getDoc(doc(db, "organisations", user.uid));
  if (byId.exists()) return { id: byId.id, ...byId.data() };
  if (!user.email) return null;
  try {
    const snap = await getDocs(query(collection(db, "organisations"), where("email", "==", user.email)));
    return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
  } catch (err) { return null; }
}

function AccessDenied({ onBack }) {
  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-heading">
          <h1>Access denied</h1>
          <p>You do not have permission to open this screen.</p>
        </div>
        <button type="button" className="login-submit" onClick={onBack}>Log out</button>
      </section>
    </main>
  );
}

function App() {
  const [screen, setScreen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "resetPassword" && params.get("oobCode")) return "reset";
    return "landing";
  });

  const [destination, setDestination] = useState(null);
  const [role, setRole] = useState("");
  const [profile, setProfile] = useState(null);
  const [orgProfile, setOrgProfile] = useState(null);
  const [registeredDonorName, setRegisteredDonorName] = useState("");
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  useEffect(() => {
    if (!orgProfile?.id) return;
    const unsub = onSnapshot(doc(db, "organisations", orgProfile.id), (snap) => {
      if (snap.exists()) setOrgProfile({ id: snap.id, ...snap.data() });
    });
    return unsub;
  }, [orgProfile?.id]);

  async function handleLogin(user) {
    setLoading(true); setLoginError("");
    try {
      const userSnapshot = await getDoc(doc(db, "users", user.uid));
      let userRole = ""; let userProfileData = {}; let org = null;

      if (userSnapshot.exists()) {
        userProfileData = userSnapshot.data();
        userRole = normalizeRole(userProfileData.role);
      } else {
        org = await findOrganisation(user);
        if (!org) throw new Error("Your account profile was not found. Please contact the administrator.");
        userProfileData = org;
        userRole = isBloodBankType(org.type) ? "bloodbankstaff" : "hospitaladmin";
      }

      const target = ROLE_DESTINATIONS[userRole];
      if (!target) throw new Error("Unrecognized role. Contact admin.");

      if (ORG_ROLES.includes(userRole)) {
        if (!org) org = await findOrganisation(user);
        setOrgProfile(org);
      } else { setOrgProfile(null); }

      setRole(userRole); setProfile(userProfileData); setDestination(target);
    } catch (error) {
      setLoginError(error.message || "Unable to load account.");
      await signOut(auth);
    } finally { setLoading(false); }
  }

  async function handleLogout() {
    await signOut(auth);
    setDestination(null); setRole(""); setProfile(null); setOrgProfile(null);
    setRegisteredDonorName(""); setLoginError(""); setScreen("landing");
  }

  if (registeredDonorName) {
    return (
      <>
        <DonorHome name={registeredDonorName} />
        <div className="login-page">
          <button className="login-submit" onClick={handleLogout}>Log out</button>
        </div>
      </>
    );
  }

  if (destination) {
    // 1. DONOR
    if (destination === "D01" || destination === "D06") {
      return (
        <DonorShell 
          active={destination} 
          onNavigate={setDestination} 
          onLogout={handleLogout}
        >
          {destination === "D01" ? (
            <DonorHome profile={profile} name={profile?.name || "Donor"} />
          ) : (
            <DonorProfile />
          )}
        </DonorShell>
      );
    }

    // 2. ADMIN
    if (destination === "A01") {
      return <AdminPage onLogout={handleLogout} />;
    }

    // 3. HOSPITAL / BLOOD BANK
    if (["HA01", "H01", "B01"].includes(destination)) {
      if (!orgProfile) {
        return <main className="login-page"><section className="login-card"><h1>Org not found</h1><button className="login-submit" onClick={handleLogout}>Log out</button></section></main>;
      }

      if (!isApproved(orgProfile)) {
        const statusString = String(orgProfile.status || "").toLowerCase();
        if (statusString.includes("reject")) {
          return <OrgRegistrationStatus org={orgProfile} onBack={handleLogout} onResubmit={() => setScreen("orgRegister")} />;
        }
        return <LockedDashboard org={orgProfile} isBloodBank={destination === "B01"} onLogout={handleLogout} />;
      }

      return (
        <StaffWorkspace 
          org={orgProfile} 
          isBloodBank={destination === "B01"} 
          onLogout={handleLogout} 
        />
      );
    }
  }

  if (loading) return <main className="login-page"><section className="login-card"><h1>Loading...</h1></section></main>;

  // PUBLIC ROUTES
  if (screen === "landing") return <S01Landing onDonate={() => setScreen("register")} onRegisterOrg={() => setScreen("orgRegister")} onLogin={() => setScreen("login")} />;
  if (screen === "orgRegister") return <OrgApp onExit={() => setScreen("landing")} />;
  if (screen === "register") return <div><DonorRegistration onRegistered={setRegisteredDonorName} /><div style={{ textAlign: "center", marginTop: "16px" }}><button onClick={() => setScreen("landing")} style={{ background: "none", border: "none", color: "var(--color-blue-600)", cursor: "pointer" }}>Back to Home</button></div></div>;
  if (screen === "forgot") return <ForgotPassword onBack={() => setScreen("login")} />;
  if (screen === "reset") return <ResetPassword onBack={() => setScreen("login")} />;

  return (
    <>
      {loginError && <p className="login-error" role="alert">{loginError}</p>}
      <Login onLogin={handleLogin} onShowRegister={() => setScreen("register")} onForgotPassword={() => setScreen("forgot")} />
      <div style={{ textAlign: "center", marginTop: "15px" }}>
        <button onClick={() => setScreen("landing")} style={{ background: "none", border: "none", color: "var(--color-blue-600)", cursor: "pointer", textDecoration: "underline" }}>Back to Cover Page</button>
      </div>
    </>
  );
}

export default App;