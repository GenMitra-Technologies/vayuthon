import React from "react";
import {
  PURPOSES,
  CONSENT_LABELS,
  CONSENT_NOTICE,
  type ConsentChoices,
} from "../../../../shared/consent";
import "./privacy.css";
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
    <fieldset className="privacy-fieldset">
      <legend>Your privacy choices</legend>
      <p className="privacy-fieldset__intro">
        {CONSENT_NOTICE}{" "}
        <a href="/privacy" target="_blank" rel="noreferrer">
          Read the privacy notice
        </a>
        .
      </p>
      {PURPOSES.filter((p) => p !== "guardian_consent_participation").map((p) => (
        <label className={`privacy-choice ${required && (p === "event_processing" || p === "age_18_declaration") ? "privacy-choice--required" : ""}`} key={p}>
          <input
            type="checkbox"
            checked={value[p] === true}
            required={
              required &&
              (p === "event_processing" || p === "age_18_declaration")
            }
            onChange={(e) => onChange({ ...value, [p]: e.target.checked })}
          /><span className="privacy-choice__label">{CONSENT_LABELS[p]}
          {required && (p === "event_processing" || p === "age_18_declaration")
            ? " (Required)"
            : ""}
          {dates[p] && (
            <small className="privacy-choice__hint">
              Last changed: {new Date(dates[p]).toLocaleString()}
            </small>
          )}</span>
        </label>
      ))}
    </fieldset>
  );
}
