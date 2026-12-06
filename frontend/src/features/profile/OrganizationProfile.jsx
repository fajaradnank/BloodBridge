import { useCallback, useEffect, useState } from 'react';
import {
  READ_ONLY_FIELDS, VARIANTS, GPS_MESSAGES, typeLabel, statusLabel, isApprovedStatus,
  validateProfile, normalizePhone, formatDate, mapEmbedUrl,
} from './profileUtils';
import { loadProfile, saveProfile } from './profileService';
import './OrganizationProfile.css';

/**
 * Shared profile screen. Wireframes: B04 (variant "bloodbank") and H11 (variant "hospital").
 * Props:  variant  "bloodbank" | "hospital"      orgId  organization document id
 */
export default function OrganizationProfile({ variant, orgId }) {
  const copy = VARIANTS[variant];
  const [loadState, setLoadState] = useState('loading'); // loading | ready | error
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);       // editable draft
  const [errors, setErrors] = useState({});
  const [gpsError, setGpsError] = useState('');
  const [locating, setLocating] = useState(false);
  const [newLocation, setNewLocation] = useState(false); // true = captured, not saved yet
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const toForm = (p) => ({
    address: p.address, contactPerson: p.contactPerson, contactPhone: p.contactPhone,
    website: p.website, location: p.location,
  });

  const load = useCallback(async () => {
    setLoadState('loading');
    try {
      const p = await loadProfile(orgId);
      setSaved(p);
      setForm(toForm(p));
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, [orgId]);

  useEffect(() => { if (orgId) load(); }, [orgId, load]);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => { const { [field]: _x, ...rest } = e; return rest; });
    setSaveError(false);
    setJustSaved(false);
  };

  // GPS is read once, on tap. The old location is only replaced when a new one is captured.
  const captureLocation = () => {
    setGpsError('');
    if (!('geolocation' in navigator)) { setGpsError(GPS_MESSAGES.unsupported); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        set('location', { lat: pos.coords.latitude, lng: pos.coords.longitude });
        setNewLocation(true);
      },
      (err) => {
        setLocating(false);
        setGpsError(err.code === 1 ? GPS_MESSAGES.denied : GPS_MESSAGES.failed); // old location kept
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const onSave = async (e) => {
    e.preventDefault();
    setSaveError(false);
    setJustSaved(false);
    const found = validateProfile(form, variant);
    setErrors(found);
    if (Object.keys(found).length) return; // invalid fields block saving

    setSaving(true);
    try {
      const p = await saveProfile(orgId, form);
      setSaved(p);
      setForm(toForm(p));
      setNewLocation(false);
      setJustSaved(true);
    } catch {
      setForm(toForm(saved)); // failed save keeps old values, including the old location
      setNewLocation(false);
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  if (loadState === 'loading') return <section className="prof"><p className="prof-muted">Loading…</p></section>;
  if (loadState === 'error') {
    return (
      <section className="prof">
        <div className="prof-banner prof-banner--error" role="alert">
          ⚠ We couldn't load your profile. Check your connection and try again.{' '}
          <button type="button" className="prof-link" onClick={load}>Try again</button>
        </div>
      </section>
    );
  }
  // Only approved organizations can open the profile.
  if (!isApprovedStatus(saved.status)) {
    return (
      <section className="prof">
        <div className="prof-banner prof-banner--locked" role="status">
          ⚠ Your account is not approved yet, so the profile is locked.
        </div>
      </section>
    );
  }

  const display = {
    ...saved,
    type: typeLabel(saved.type),
    status: statusLabel(saved.status),
    approvedAt: formatDate(saved.approvedAt),
  };
  const unchanged =
    !newLocation &&
    form.address === saved.address && form.contactPerson === saved.contactPerson &&
    form.website === saved.website &&
    (normalizePhone(form.contactPhone) ?? form.contactPhone) === (normalizePhone(saved.contactPhone) ?? saved.contactPhone);

  const field = (id, label, input, error, hint) => (
    <div className="prof-field">
      <label htmlFor={id}>{label}</label>
      {input}
      {hint && !error && <span className="prof-hint">{hint}</span>}
      {error && <span className="prof-error" role="alert">⚠ {error}</span>}
    </div>
  );
  const text = (id, key, extra = {}) => (
    <input
      id={id}
      className={`prof-input${errors[key] ? ' prof-input--error' : ''}`}
      value={form[key]}
      onChange={(e) => set(key, e.target.value)}
      aria-invalid={Boolean(errors[key])}
      disabled={saving}
      {...extra}
    />
  );

  return (
    <section className={`prof prof--${variant}`}>
      <h1 className="prof-title">{variant === 'hospital' ? 'Hospital profile' : 'Organization Profile'}</h1>
      {saveError && <div className="prof-banner prof-banner--error" role="alert">⚠ {copy.saveError}</div>}

      <form onSubmit={onSave} noValidate>
        <div className="prof-grid">
          <div className="prof-col">
            {READ_ONLY_FIELDS.map(([key, label]) => (
              <div className="prof-field" key={key}>
                <span className="prof-label">{label}</span>
                <div className="prof-readonly">{display[key] || '—'} <span className="prof-lock">locked</span></div>
              </div>
            ))}
          </div>

          <div className="prof-col">
            {field('p-address', <>Address <b className="prof-req">*</b></>, text('p-address', 'address'), errors.address)}

            <div className="prof-field">
              <span className="prof-label">Location <b className="prof-req">*</b></span>
              <button type="button" className="prof-btn" onClick={captureLocation} disabled={locating || saving}>
                {locating ? 'Getting location…' : copy.gpsLabel}
              </button>
              {newLocation && <span className="prof-hint">New location captured. Save to apply it.</span>}
              {(errors.location || gpsError) && (
                <span className="prof-error" role="alert">⚠ {gpsError || errors.location}</span>
              )}
              <div className="prof-map">
                {form.location ? (
                  <iframe title="Organization location" src={mapEmbedUrl(form.location)} loading="lazy" />
                ) : (
                  <span className="prof-muted">Map: organization location (not captured)</span>
                )}
              </div>
            </div>

            {field('p-person', <>Contact person <b className="prof-req">*</b></>, text('p-person', 'contactPerson'), errors.contactPerson)}
            {field('p-phone', <>Contact phone <b className="prof-req">*</b></>,
              text('p-phone', 'contactPhone', { inputMode: 'tel', placeholder: '0300-0000000' }),
              errors.contactPhone, copy.phoneHint)}
            {field('p-web', 'Website (optional)', text('p-web', 'website', { inputMode: 'url', placeholder: 'https://example.com' }), errors.website)}
          </div>
        </div>

        <p className="prof-hint">* = mandatory field. Greyed fields cannot be edited.</p>
        <button type="submit" className="prof-save" disabled={saving || unchanged}>
          {saving ? 'Saving…' : copy.saveLabel}
        </button>
        {justSaved && <span className="prof-ok" role="status">✓ Saved</span>}
      </form>
    </section>
  );
}
