// FR15.1 (H09)
import { useEffect, useState } from "react";
import { BLOOD_GROUPS, URGENCIES, callApi } from "./shared";

export default function CreateBBRequest({ initial, onSent }) {
  const [group, setGroup] = useState(initial?.bloodGroup || "");
  const [bankIds, setBankIds] = useState(initial?.bankIds?.length ? initial.bankIds : [""]);
  const [units, setUnits] = useState("");
  const [urgency, setUrgency] = useState("");
  const [banks, setBanks] = useState([]);
  const [errors, setErrors] = useState([]);
  const [duplicate, setDuplicate] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setBanks([]);
    if (!group) return;
    let stale = false;
    callApi("nearby", { bloodGroup: group })
      .then((res) => !stale && setBanks(res.banks))
      .catch((err) => !stale && setErrors([err.message]));
    return () => { stale = true; };
  }, [group]);

  function changeBanks(next) {
    setBankIds(next);
    setDuplicate(false);
    setErrors([]);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const chosen = bankIds.filter(Boolean);
    const found = [];
    if (!chosen.length) found.push("Blood bank: Choose at least one blood bank.");
    if (!group) found.push("Blood group: Select a blood group.");
    if (!/^\d+$/.test(units.trim()) || Number(units) < 1 || Number(units) > 50)
      found.push("Units: Enter a whole number from 1 to 50.");
    if (!urgency) found.push("Urgency: Select an urgency level.");
    if (banks.length && chosen.some((id) => !banks.find((b) => b.id === id)?.units))
      found.push("No stock: This blood bank has no units of this blood group and cannot be selected.");
    setErrors(found);
    if (found.length) return;

    setSending(true);
    try {
      const res = await callApi("send", { bankIds: chosen, bloodGroup: group, units: Number(units), urgency });
      onSent(res.ids);
    } catch (err) {
      setDuplicate(err.code === "duplicate");
      setErrors([err.status && err.status < 500 ? err.message : "We couldn't send the request. Nothing was sent. Try again."]);
      setSending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h2>Request blood from blood bank</h2>
      {errors.map((e) => <p key={e} className="bb-error" role="alert">{e}</p>)}

      <fieldset className="bb-fieldset">
        <legend>Blood bank *</legend>
        {!group && <p className="bb-hint">Choose a blood group to list blood banks.</p>}
        {bankIds.map((id, i) => (
          <div className="bb-row" key={i}>
            <select
              className="bb-input"
              aria-label={`Blood bank ${i + 1}`}
              value={id}
              onChange={(e) => changeBanks(bankIds.map((x, j) => (j === i ? e.target.value : x)))}
            >
              <option value="">Select a blood bank</option>
              {banks.map((b) => (
                <option key={b.id} value={b.id} disabled={!b.units || (b.id !== id && bankIds.includes(b.id))}>
                  {b.name} · {b.units} units {group}
                </option>
              ))}
            </select>
            {bankIds.length > 1 && (
              <button type="button" className="bb-btn" onClick={() => changeBanks(bankIds.filter((_, j) => j !== i))}>
                Remove
              </button>
            )}
          </div>
        ))}
        <button type="button" className="bb-link" onClick={() => changeBanks([...bankIds, ""])}>
          + Add another blood bank
        </button>
      </fieldset>

      <div className="bb-row">
        <label className="bb-label">
          Blood group *
          <select className="bb-input" value={group} onChange={(e) => { setGroup(e.target.value); setDuplicate(false); }}>
            <option value="">Select</option>
            {BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className="bb-label">
          Units required *
          <input className="bb-input bb-units" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} />
          <span className="bb-hint">Can be more than the stock shown.</span>
        </label>
      </div>

      <fieldset className="bb-fieldset">
        <legend>Urgency *</legend>
        <div className="bb-row">
          {URGENCIES.map((u) => (
            <label key={u}>
              <input type="radio" name="urgency" checked={urgency === u} onChange={() => setUrgency(u)} /> {u}
            </label>
          ))}
        </div>
      </fieldset>

      <p className="bb-hint">
        The blood bank has 30 minutes to confirm or decline. Urgency is shown to the blood bank and sorts its list.
      </p>
      <button className="bb-btn bb-primary" disabled={sending || duplicate}>
        {sending ? "Sending..." : "Send request"}
      </button>
    </form>
  );
}
