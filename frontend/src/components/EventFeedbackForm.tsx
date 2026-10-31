import React, { useEffect, useRef, useState } from "react";
import "../styles/event-feedback.css";

const feedbackCategories = [
  {
    value: "event_experience",
    label: "Event experience",
    description: "Venue, sessions, and event-day experience",
  },
  {
    value: "registration",
    label: "Registration",
    description: "Sign-up, check-in, and participant support",
  },
  {
    value: "website_issue",
    label: "Website issue",
    description: "Website, dashboard, or online tools",
  },
  {
    value: "suggestion",
    label: "Suggestion",
    description: "An idea to make VAYUTHON better",
  },
  {
    value: "other",
    label: "Other",
    description: "Something else you want us to know",
  },
] as const;
const ratingLabels = ["Poor", "Needs improvement", "Okay", "Good", "Excellent"];
type RatingCategory = (typeof feedbackCategories)[number]["value"];
const emptyRatings = (): Record<RatingCategory, number | null> => ({
  event_experience: null,
  registration: null,
  website_issue: null,
  suggestion: null,
  other: null,
});

export default function EventFeedbackForm() {
  const api = (import.meta.env.PUBLIC_API_URL || "").replace(/\/$/, "");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [shareIdentity, setShareIdentity] = useState(false);
  const [ratings, setRatings] = useState(emptyRatings);
  const [hoverRatings, setHoverRatings] = useState<Partial<Record<RatingCategory, number>>>({});
  const submission = useRef<{ id: string; payload: string } | null>(null);
  const submitting = useRef(false);

  const loadConfig = async (signal?: AbortSignal) => {
    setError("");
    try {
      const response = await fetch(`${api}/api/event-feedback/config`, {
        signal,
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Could not check feedback availability.");
      setEnabled(data.enabled);
    } catch (err) {
      if (signal?.aborted) return;
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect. Please try again.",
      );
    }
  };
  useEffect(() => {
    const controller = new AbortController();
    setSignedIn(Boolean(localStorage.getItem("vayuthon_token")));
    void loadConfig(controller.signal);
    return () => controller.abort();
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const fields = new FormData(form);
    const categoryRatings = Object.fromEntries(
      feedbackCategories.map((category) => [
        category.value,
        Number(fields.get(`rating_${category.value}`)),
      ]),
    ) as Record<RatingCategory, number>;
    const payload = {
      categoryRatings,
      message: String(fields.get("message") || "").trim(),
      name: shareIdentity ? "" : String(fields.get("name") || "").trim(),
      email: shareIdentity ? "" : String(fields.get("email") || "").trim(),
      shareIdentity,
    };
    if (payload.message.length < 10) {
      setError("Please enter at least 10 characters of feedback.");
      return;
    }
    const serialized = JSON.stringify(payload);
    // Reuse the same key after network errors, but allow edited responses.
    if (!submission.current || submission.current.payload !== serialized)
      submission.current = { id: crypto.randomUUID(), payload: serialized };
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const token = shareIdentity
        ? localStorage.getItem("vayuthon_token")
        : null;
      const response = await fetch(`${api}/api/event-feedback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ...payload,
          submissionId: submission.current.id,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          response.status === 429
            ? "You have sent several requests. Please wait a minute before retrying."
            : data.error || "Could not send feedback. Please try again.",
        );
      setSuccess(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect. Your feedback is still here; please retry.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="feedback-card neo-card">
      {success ? (
        <div role="status">
          <h2>Thank you for sharing.</h2>
          <p>Your feedback has been sent to the organizing team.</p>
          <a href="/dashboard">Return to dashboard →</a>
        </div>
      ) : (
        <>
          {enabled === null && !error && (
            <p role="status">Checking feedback availability…</p>
          )}
          {enabled === false && (
            <p role="status">
              Feedback collection is currently closed. For help,{" "}
              <a href="/contact">contact the organizing team</a>.
            </p>
          )}
          {error && (
            <p className="feedback-error" role="alert">
              {error}
            </p>
          )}
          {enabled === null && error && (
            <button
              type="button"
              className="btn-builder-white"
              onClick={() => void loadConfig()}
            >
              Retry
            </button>
          )}
          {enabled && (
            <form onSubmit={submit} className="feedback-form" aria-busy={busy}>
              <fieldset className="feedback-rating-fieldset">
                <legend>Rate each category</legend>
                <div className="feedback-category-ratings">
                  {feedbackCategories.map((category) => {
                    const hover = hoverRatings[category.value];
                    const selected = ratings[category.value];
                    const highlighted = hover ?? selected ?? 0;
                    return (
                      <div className="feedback-category-rating-row" key={category.value}>
                        <div className="feedback-category-rating-label">
                          <strong>{category.label}</strong>
                          <small>{category.description}</small>
                        </div>
                        <div
                          className="feedback-star-choices"
                          role="radiogroup"
                          aria-label={`${category.label} rating`}
                          onMouseLeave={() => setHoverRatings((current) => ({ ...current, [category.value]: undefined }))}
                        >
                          {ratingLabels.map((label, index) => {
                            const value = index + 1;
                            return (
                              <label
                                className={`feedback-star-choice ${value <= highlighted ? "highlighted" : ""}`}
                                key={value}
                                onMouseEnter={() => setHoverRatings((current) => ({ ...current, [category.value]: value }))}
                              >
                                <input
                                  type="radio"
                                  name={`rating_${category.value}`}
                                  value={value}
                                  required
                                  checked={selected === value}
                                  onChange={() => setRatings((current) => ({ ...current, [category.value]: value }))}
                                />
                                <span className="feedback-star" aria-hidden="true">★</span>
                                <span className="feedback-star-sr-only">{value} of 5 — {label}</span>
                              </label>
                            );
                          })}
                        </div>
                        <span className="feedback-category-rating-value" aria-live="polite">
                          {selected ? `${selected}/5 · ${ratingLabels[selected - 1]}` : "Select a rating"}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <small className="feedback-rating-help">Choose one to five stars for each area.</small>
              </fieldset>
              <label>
                Feedback / suggestions (details)
                <textarea
                  name="message"
                  required
                  minLength={10}
                  maxLength={3000}
                  rows={6}
                  placeholder="Share what went well, or tell us what we can improve."
                  aria-describedby="feedback-message-help"
                />
              </label>
              <small id="feedback-message-help">
                10–3000 characters. Please avoid including passwords, payment
                details, or other sensitive information.
              </small>
              {signedIn && (
                <label className="feedback-checkbox">
                  <input
                    type="checkbox"
                    checked={shareIdentity}
                    onChange={(e) => setShareIdentity(e.target.checked)}
                  />
                  Share my signed-in name and email with the organizers
                </label>
              )}
              {!shareIdentity && (
                <>
                  <p className="feedback-muted">
                    Leave both fields blank to submit anonymously. Your account
                    will not be attached.
                  </p>
                  <label>
                    Name (optional)
                    <input name="name" maxLength={100} autoComplete="name" />
                  </label>
                  <label>
                    Email (optional)
                    <input
                      name="email"
                      type="email"
                      maxLength={254}
                      autoComplete="email"
                    />
                  </label>
                </>
              )}
              <p className="feedback-muted">
                Responses and any contact details are visible only to authorized
                administrators. See our <a href="/privacy">privacy policy</a>.
                This form does not provide a reply thread; use{" "}
                <a href="/contact">the helpdesk</a> for support.
              </p>
              <button
                type="submit"
                className="btn-builder-orange"
                disabled={busy}
              >
                {busy ? "Sending…" : "Send feedback"}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
