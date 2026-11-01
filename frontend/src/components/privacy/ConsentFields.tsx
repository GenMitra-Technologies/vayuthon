import React from "react";
import {
  PURPOSES,
  CONSENT_LABELS,
  CONSENT_NOTICE,
  type ConsentChoices,
} from "../../../../shared/consent";
export default function ConsentFields({
  value,
  onChange,
  required = true,
  dates = {},
}: {
  value: ConsentChoices;
  onChange: (v: ConsentChoices) => void;
  required?: boolean;
  dates?: Record<string, string>;
}) {
  return (
    <fieldset
      style={{ border: "1px solid #CBD5E1", padding: 16, borderRadius: 8 }}
    >
      <legend>Your privacy choices</legend>
      <p>
        {CONSENT_NOTICE}{" "}
        <a href="/privacy" target="_blank" rel="noreferrer">
          Read the privacy notice
        </a>
        .
      </p>
      {PURPOSES.filter((p) => p !== "guardian_consent_participation").map((p) => (
        <label key={p} style={{ display: "block", margin: "12px 0" }}>
          <input
            type="checkbox"
            checked={value[p] === true}
            required={
              required &&
              (p === "event_processing" || p === "age_18_declaration")
            }
            onChange={(e) => onChange({ ...value, [p]: e.target.checked })}
          />{" "}
          {CONSENT_LABELS[p]}
          {required && (p === "event_processing" || p === "age_18_declaration")
            ? " (Required)"
            : ""}
          {dates[p] && (
            <small style={{ display: "block" }}>
              Last changed: {new Date(dates[p]).toLocaleString()}
            </small>
          )}
        </label>
      ))}
    </fieldset>
  );
}
