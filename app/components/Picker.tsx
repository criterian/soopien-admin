'use client';

import { useId, useState } from 'react';

export type Option = { value: string; label: string };

/**
 * Single-select over known options + an "add new" escape hatch for anything not
 * listed. A value that isn't a known option (legacy/free-text data) is surfaced
 * as its own "custom" option rather than silently dropped.
 *
 * `searchable` swaps the dropdown for a type-to-filter input, for lists too long
 * to scroll (thousands of people, hundreds of publishers). Typing an existing
 * name picks it; anything else is resolved on save, where differently spelled
 * names ("Yapi Kredi", "YKY") still land on the existing record.
 */
export function Picker({
  label,
  value,
  onChange,
  options,
  placeholder,
  searchable = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  placeholder: string;
  searchable?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const listId = useId();

  if (searchable) {
    const known = !value.trim() || options.some((o) => o.value === value.trim());
    return (
      <div className="field">
        <label>{label}</label>
        <input list={listId} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
        <datalist id={listId}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label === o.value ? undefined : o.label}
            </option>
          ))}
        </datalist>
        {known ? null : (
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            Not in the list — matched to an existing spelling on save, or added as new.
          </div>
        )}
      </div>
    );
  }

  const known = options.some((o) => o.value === value);
  const opts = !value || known ? options : [{ value, label: `${value} — custom` }, ...options];

  return (
    <div className="field">
      <label>{label}</label>
      {adding ? (
        <div style={{ display: 'flex', gap: 6 }}>
          <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} style={{ flex: 1, minWidth: 0 }} />
          <button type="button" className="btn sm" onClick={() => setAdding(false)}>
            Done
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 6 }}>
          <select value={value} onChange={(e) => onChange(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
            <option value="">— none —</option>
            {opts.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <button type="button" className="btn sm" onClick={() => { onChange(''); setAdding(true); }} title={placeholder}>
            + New
          </button>
        </div>
      )}
    </div>
  );
}
