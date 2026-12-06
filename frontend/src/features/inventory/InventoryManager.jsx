// FR14.1 (blood bank, B03) and FR14.2 (hospital, H06)
import { useCallback, useEffect, useState } from "react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "../../firebase";
import { BLOOD_GROUPS, formatTime } from "./shared";

const INVALID = "Enter a whole number from 0 to 9999.";

export default function InventoryManager({ orgId, isBloodBank }) {
  const [saved, setSaved] = useState(null); // { units, updatedAt }
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const snap = await getDoc(doc(db, "inventory", orgId));
    const data = snap.exists() ? snap.data() : {};
    const units = Object.fromEntries(BLOOD_GROUPS.map((g) => [g, data.units?.[g] ?? 0]));
    setSaved({ units, updatedAt: data.updatedAt || {} });
    setValues(Object.fromEntries(BLOOD_GROUPS.map((g) => [g, String(units[g])])));
  }, [orgId]);

    useEffect(() => {
    load().catch((err) => {
      console.error("INVENTORY LOAD ERROR:", err); // Check your F12 console for this!
      setMessage({ 
        error: true, 
        text: `We couldn't load your inventory. Error: ${err.message}` // Shows the real error on screen
      });
      setSaved({ units: {}, updatedAt: {} }); // Stops the "Loading..." screen from freezing
    });
  }, [load]);

  async function handleSave(event) {
    event.preventDefault();
    setMessage(null);

    const found = {};
    BLOOD_GROUPS.forEach((g) => {
      if (!/^\d{1,4}$/.test(values[g].trim())) found[g] = INVALID;
    });
    setErrors(found);
    if (Object.keys(found).length) return; // nothing is saved

    const changed = BLOOD_GROUPS.filter((g) => Number(values[g]) !== saved.units[g]);
    if (!changed.length) {
      setMessage({ text: "No changes to save." });
      return;
    }

    const pick = (fn) => Object.fromEntries(changed.map((g) => [g, fn(g)]));
    setSaving(true);
    try {
      await setDoc(
        doc(db, "inventory", orgId),
        {
          orgId,
          units: pick((g) => Number(values[g])),
          updatedAt: pick(() => serverTimestamp()),
          updatedBy: pick(() => auth.currentUser.uid),
        },
        { merge: true }
      );
    } catch (err) {
      console.error(err);
      setValues(Object.fromEntries(BLOOD_GROUPS.map((g) => [g, String(saved.units[g])])));
      setMessage({ error: true, text: "We couldn't save your inventory. Your old values are kept. Try again." });
      setSaving(false);
      return;
    }
    await load().catch((err) => console.error(err));
    setMessage({ text: "Inventory saved." });
    setSaving(false);
  }

  return (
    <section>
      <h2>{isBloodBank ? "Units per blood group" : "Our blood inventory"}</h2>
      {message && <p className={message.error ? "bb-error" : "bb-ok"} role="alert">{message.text}</p>}
      {!saved ? (
        !message && <p>Loading inventory...</p>
      ) : (
        <form onSubmit={handleSave} noValidate>
          <div className="bb-table-wrap">
            <table className="bb-table">
              <thead>
                <tr><th>Blood group</th><th>Units available *</th><th>Last updated</th></tr>
              </thead>
              <tbody>
                {BLOOD_GROUPS.map((g) => (
                  <tr key={g}>
                    <th scope="row">{g}</th>
                    <td>
                      <input
                        className="bb-input bb-units"
                        inputMode="numeric"
                        aria-label={`Units of ${g}`}
                        aria-invalid={!!errors[g]}
                        value={values[g]}
                        onChange={(e) => setValues({ ...values, [g]: e.target.value })}
                      />
                      {errors[g] && <div className="bb-field-error">{errors[g]}</div>}
                    </td>
                    <td>{formatTime(saved.updatedAt[g])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="bb-btn bb-primary" disabled={saving}>
            {saving ? "Saving..." : "Save inventory"}
          </button>
          <p className="bb-hint">
            {isBloodBank
              ? "Approved hospitals within 50 km can see these numbers."
              : "Only your hospital can see this. It never changes by itself."}
          </p>
        </form>
      )}
    </section>
  );
}
