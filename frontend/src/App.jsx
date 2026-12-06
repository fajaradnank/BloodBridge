
import { useState, useEffect } from "react";
import {
  doc,
  getDoc,
  onSnapshot,
  collection,
  query,
  where,
  getDocs,
  updateDoc,
} from "firebase/firestore";
import { signOut } from "firebase/auth";

import S01Landing from "./S01Landing";
import Login from "./Login";
import ForgotPassword from "./ForgotPassword";
import ResetPassword from "./ResetPassword";
import DonorRegistration from "./DonorRegistration";
import DonorHome from "./DonorHome";
import AdminPage from "./admin/AdminPage";
import OrgApp from "./OrgApp";
import LockedDashboard from "./features/auth/LockedDashboard";
import OrgRegistrationStatus from "./OrgRegistrationStatus";
import EmergencyRequestForm from "./features/requests/EmergencyRequestForm";

import { auth, db } from "./firebase";
import "./styles/tokens.css";
import "./Login.css";

// ---------- ACCESS CONTROL (FR3 / DR3) ----------

const ROLE_DESTINATIONS = {
  donor: "D01",
  hospitalstaff: "H01",
  hospitaladmin: "HA01",
  platformadmin: "A01",
  bloodbankstaff: "B01",
};

const ALLOWED_SCREENS = {
  donor: ["D01"],
  hospitaladmin: ["HA01", "H01"],
  hospitalstaff: ["H01"],
  bloodbankstaff: ["B01"],
  platformadmin: ["A01"],
};

const ORG_ROLES = ["hospitaladmin", "hospitalstaff", "bloodbankstaff"];

function normalizeRole(role = "") {
  return String(role).toLowerCase().replace(/[\s_-]/g, "");
}

function isBloodBankType(type = "") {
  return String(type)
    .toLowerCase()
    .replace(/[\s_-]/g, "")
    .includes("bloodbank");
}

function canAccess(role, screen) {
  return !!ALLOWED_SCREENS[role]?.includes(screen);
}

function isApproved(org) {
  return String(org?.status || "").trim().toLowerCase() === "approved";
}

async function findOrganisation(user) {
  if (!user) return null;

  const byId = await getDoc(doc(db, "organisations", user.uid));

  if (byId.exists()) {
    return { id: byId.id, ...byId.data() };
  }

  if (!user.email) return null;

  try {
    const snap = await getDocs(
      query(
        collection(db, "organisations"),
        where("email", "==", user.email)
      )
    );

    return snap.empty
      ? null
      : { id: snap.docs[0].id, ...snap.docs[0].data() };
  } catch (err) {
    console.error("Organisation email lookup failed:", err);
    return null;
  }
}

function AccessDenied({ onBack }) {
  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-heading">
          <h1>Access denied</h1>
          <p>You do not have permission to open this screen.</p>
        </div>

        <button
          type="button"
          className="login-submit"
          onClick={onBack}
        >
          Log out
        </button>
      </section>
    </main>
  );
}

// ---------- APP ----------

function App() {
  const [screen, setScreen] = useState(() => {
    const params = new URLSearchParams(window.location.search);

    if (
      params.get("mode") === "resetPassword" &&
      params.get("oobCode")
    ) {
      return "reset";
    }

    return "landing";
  });

  const [destination, setDestination] = useState(null);
  const [role, setRole] = useState("");
  const [profile, setProfile] = useState(null);
  const [orgProfile, setOrgProfile] = useState(null);
  const [registeredDonorName, setRegisteredDonorName] = useState("");
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [locationUpdating, setLocationUpdating] = useState(false);

  // ---------- TEMPORARY TEST HOSPITAL LOCATION UPDATE ----------

  async function updateTestHospitalLocation() {
    setLocationUpdating(true);

    try {
      const hospitalRef = doc(
        db,
        "organisations",
        "RgXAfsMRTueCcjBgV66wSbNr2Hm2"
      );

      await updateDoc(hospitalRef, {
        hospitalLocation: {
          lat: 24.123456,
          lng: 67.123456,
        },
      });

      alert("Test Hospital location updated successfully!");
    } catch (error) {
      console.error("Location update failed:", error);
      alert(
        "Could not update the hospital location. Check the Firestore rules and browser console."
      );
    } finally {
      setLocationUpdating(false);
    }
  }

  // Guarded navigation.
  function navigate(target) {
    if (!canAccess(role, target)) {
      console.warn(`Blocked: role "${role}" cannot open ${target}`);
      return false;
    }

    setDestination(target);
    return true;
  }

  // Live organisation status updates.
  useEffect(() => {
    if (!orgProfile?.id) return;

    const unsub = onSnapshot(
      doc(db, "organisations", orgProfile.id),
      (snap) => {
        if (snap.exists()) {
          setOrgProfile({ id: snap.id, ...snap.data() });
        }
      },
      (err) => console.error("Org status listener failed:", err)
    );

    return unsub;
  }, [orgProfile?.id]);

  async function handleLogin(user) {
    setLoading(true);
    setLoginError("");

    try {
      const userSnapshot = await getDoc(doc(db, "users", user.uid));

      let userRole = "";
      let userProfileData = {};
      let org = null;

      if (userSnapshot.exists()) {
        userProfileData = userSnapshot.data();
        userRole = normalizeRole(userProfileData.role);
      } else {
        org = await findOrganisation(user);

        if (!org) {
          throw new Error(
            "Your account profile was not found. Please contact the administrator."
          );
        }

        userProfileData = org;
        userRole = isBloodBankType(org.type)
          ? "bloodbankstaff"
          : "hospitaladmin";
      }

      const target = ROLE_DESTINATIONS[userRole];

      if (!target) {
        throw new Error(
          "Your account has an unrecognized role. Please contact the administrator."
        );
      }

      if (ORG_ROLES.includes(userRole)) {
        if (!org) {
          org = await findOrganisation(user);
        }

        setOrgProfile(org);
      } else {
        setOrgProfile(null);
      }

      setRole(userRole);
      setProfile(userProfileData);
      setDestination(target);
    } catch (error) {
      console.error("Login redirect failed:", error);

      setLoginError(
        error.message || "Unable to load your account. Please try again."
      );

      await signOut(auth);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed:", error);
    }

    setDestination(null);
    setRole("");
    setProfile(null);
    setOrgProfile(null);
    setRegisteredDonorName("");
    setLoginError("");
    setScreen("landing");

    window.history.replaceState(
      {},
      document.title,
      window.location.pathname
    );
  }

  // ---------- RENDER LOGIC ----------

  if (registeredDonorName) {
    return (
      <>
        <DonorHome name={registeredDonorName} />

        <div className="login-page">
          <button
            type="button"
            className="login-submit"
            onClick={handleLogout}
          >
            Log out
          </button>
        </div>
      </>
    );
  }

  if (destination) {
    if (!canAccess(role, destination)) {
      return <AccessDenied onBack={handleLogout} />;
    }

    // 1. DONOR DASHBOARD
    if (destination === "D01") {
      return (
        <>
          <DonorHome name={profile?.name || "Donor"} />

          <div className="login-page">
            <button
              type="button"
              className="login-submit"
              onClick={handleLogout}
            >
              Log out
            </button>
          </div>
        </>
      );
    }

    // 2. PLATFORM ADMIN DASHBOARD
    if (destination === "A01") {
      return <AdminPage onLogout={handleLogout} />;
    }

    // 3. HOSPITAL / BLOOD BANK DASHBOARDS
    if (["HA01", "H01", "B01"].includes(destination)) {
      if (!orgProfile) {
        return (
          <main className="login-page">
            <section className="login-card">
              <div className="login-heading">
                <h1>Organization not found</h1>
                <p>
                  We could not find your organization record.
                  Please contact the administrator.
                </p>
              </div>

              <button
                type="button"
                className="login-submit"
                onClick={handleLogout}
              >
                Log out
              </button>
            </section>
          </main>
        );
      }

      if (!isApproved(orgProfile)) {
        const statusString = String(
          orgProfile.status || ""
        ).toLowerCase();

        if (statusString.includes("reject")) {
          return (
            <OrgRegistrationStatus
              org={orgProfile}
              onBack={handleLogout}
              onResubmit={() => setScreen("orgRegister")}
            />
          );
        }

        return (
          <LockedDashboard
            org={orgProfile}
            isBloodBank={destination === "B01"}
            onLogout={handleLogout}
          />
        );
      }

      // 4. APPROVED HOSPITAL DASHBOARD
      if (["HA01", "H01"].includes(destination)) {
        return (
          <main
            className="login-page"
            style={{ background: "var(--color-blue-50)" }}
          >
            <section
              className="login-card"
              style={{
                borderRadius: "var(--radius-lg)",
                padding: "var(--space-8)",
                maxWidth: "700px",
                width: "100%",
              }}
            >
              <div
                className="login-heading"
                style={{ textAlign: "center" }}
              >
                <h1>Hospital Dashboard</h1>

                <p>
                  Welcome
                  {profile?.name ? `, ${profile.name}` : ""}.
                </p>

                <p style={{ color: "var(--color-blue-600)" }}>
                  Status: Approved
                </p>
              </div>

              {/* TEMPORARY BUTTON: REMOVE AFTER TESTING */}
              <button
                type="button"
                className="login-submit"
                onClick={updateTestHospitalLocation}
                disabled={locationUpdating}
                style={{ marginBottom: "16px" }}
              >
                {locationUpdating
                  ? "Updating Location..."
                  : "Update Test Hospital Location"}
              </button>

              <EmergencyRequestForm orgProfile={orgProfile} />

              <button
                type="button"
                className="login-submit"
                onClick={handleLogout}
              >
                Log out
              </button>
            </section>
          </main>
        );
      }

      // 5. APPROVED BLOOD BANK DASHBOARD
      if (destination === "B01") {
        return (
          <main
            className="login-page"
            style={{ background: "var(--color-blue-50)" }}
          >
            <section className="login-card">
              <h1>Blood Bank Dashboard</h1>

              <p>
                Welcome
                {profile?.name ? `, ${profile.name}` : ""}.
              </p>

              <p>Status: Approved</p>

              <button
                type="button"
                className="login-submit"
                onClick={handleLogout}
              >
                Log out
              </button>
            </section>
          </main>
        );
      }
    }
  }

  if (loading) {
    return (
      <main className="login-page">
        <section className="login-card">
          <h1>Loading your account...</h1>
        </section>
      </main>
    );
  }

  // ---------- PUBLIC SCREENS ----------

  if (screen === "landing") {
    return (
      <S01Landing
        onDonate={() => setScreen("register")}
        onRegisterOrg={() => setScreen("orgRegister")}
        onLogin={() => setScreen("login")}
      />
    );
  }

  if (screen === "orgRegister") {
    return <OrgApp onExit={() => setScreen("landing")} />;
  }

  if (screen === "register") {
    return (
      <div>
        <DonorRegistration onRegistered={setRegisteredDonorName} />

        <div style={{ textAlign: "center", marginTop: "16px" }}>
          <button
            type="button"
            onClick={() => setScreen("landing")}
            style={{
              background: "none",
              border: "none",
              color: "var(--color-blue-600)",
              cursor: "pointer",
            }}
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  if (screen === "forgot") {
    return <ForgotPassword onBack={() => setScreen("login")} />;
  }

  if (screen === "reset") {
    return <ResetPassword onBack={() => setScreen("login")} />;
  }

  return (
    <>
      {loginError && (
        <p className="login-error" role="alert">
          {loginError}
        </p>
      )}

      <Login
        onLogin={handleLogin}
        onShowRegister={() => setScreen("register")}
        onForgotPassword={() => setScreen("forgot")}
      />

      <div style={{ textAlign: "center", marginTop: "15px" }}>
        <button
          type="button"
          onClick={() => setScreen("landing")}
          style={{
            background: "none",
            border: "none",
            color: "var(--color-blue-600)",
            cursor: "pointer",
            textDecoration: "underline",
          }}
        >
          Back to Cover Page
        </button>
      </div>
    </>
  );
}

export default App;
