// FR14.3 (H07)
import { useEffect, useState } from "react";
import { BLOOD_GROUPS, callApi, formatTime } from "./shared";

export default function NearbyStock({ onRequest }) {
  const [group, setGroup] = useState("");
  const [banks, setBanks] = useState(null);
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    setBanks(null);
    setSelected([]);
    setError("");
    if (!group) return;
    let stale = false;
    callApi("nearby", { bloodGroup: group })
      .then((res) => !stale && setBanks(res.banks))
      .catch((err) => !stale && setError(err.message));
    return () => { stale = true; };
  }, [group]);

  const toggle = (id) =>
    setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <section>
      <h2>Nearby blood bank stock</h2>
      <label className="bb-label">
        Blood group *
        <select className="bb-input" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Select</option>
          {BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>

      {error && <p className="bb-error" role="alert">{error}</p>}
      {!group && <p className="bb-hint">Choose a blood group to see nearby blood bank stock.</p>}
      {group && !banks && !error && <p>Loading...</p>}
      {banks?.length === 0 && <p className="bb-hint">No approved blood bank is within 50 km of your hospital.</p>}

      {banks?.length > 0 && (
        <>
          <div className="bb-table-wrap">
            <table className="bb-table">
              <thead>
                <tr><th>Select</th><th>Blood bank</th><th>Distance</th><th>Units {group}</th><th>Last updated</th></tr>
              </thead>
              <tbody>
                {banks.map((b) => (
                  <tr key={b.id} className={b.units ? "" : "bb-muted"}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${b.name}`}
                        disabled={!b.units}
                        checked={selected.includes(b.id)}
                        onChange={() => toggle(b.id)}
                      />
                    </td>
                    <td>{b.name}</td>
                    <td>{b.distanceKm.toFixed(1)} km</td>
                    <td>{b.units || "0 · cannot be selected"}</td>
                    <td>{formatTime(b.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="bb-hint">
            Stock is what the blood bank last reported. A request is not automatic: the blood bank must confirm or decline it.
          </p>
          <button
            type="button"
            className="bb-btn bb-primary"
            disabled={!selected.length}
            onClick={() => onRequest({ bloodGroup: group, bankIds: selected })}
          >
            Request from selected ({selected.length})
          </button>
        </>
      )}
    </section>
  );
}
