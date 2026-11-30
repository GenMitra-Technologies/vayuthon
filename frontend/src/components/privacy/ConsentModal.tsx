import React, { useEffect, useRef, useState } from "react";
import { CONDUCT_PRIVACY_NOTICE, CONSENT_MODAL_COPY, LEGAL_SAFETY_NOTICE, NOTICE_VERSION } from "../../../../shared/consent";
import { createPortal } from "react-dom";
import "./privacy.css";

const sectionDetails: Record<string, string> = {
  "What we collect": "GenMitra Innovations LLP collects your name, contact details, college, team and project information for VAYUTHON.",
  "Why": "We use this information to manage registration, event entry and participation, communicate event updates and issue certificates.",
  "Photos and video at the event": "Your agreement includes permission to use event photos and video featuring you in event broadcasts and publicity.",
  "Sharing with your college": "Your agreement includes sharing your participation information with your college for recognition and attendance.",
  "Who else can see it": `Authorized event staff and operational partners use information needed to run the event. If you enable optional sharing below, your profile and contact details may also be shared with hiring, education and study abroad partners. ${LEGAL_SAFETY_NOTICE}`,
  "How long we keep it": "Information is retained for event administration and certificate issuance. Transaction records and other legally required records may be retained to meet applicable obligations.",
  "How to withdraw": "Sign in with your registered email and open Dashboard → Profile → Manage privacy choices to change or withdraw your choices. Withdrawing event processing stops participation beyond essential operations. For copies already shared, contact the organizers for follow-up.",
  "Contact vayuthon@genmitra.com": "For privacy questions or requests to access, correct or delete your information, contact vayuthon@genmitra.com.",
};
export default function ConsentModal({ variant, onAgree, onCancel, optionalSharingUnavailable = false }: {
  variant: "adult_captain" | "member";
  onAgree: (input: { optionalOpportunities: boolean }) => void;
  onCancel?: () => void;
  optionalSharingUnavailable?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  const [read, setRead] = useState(false), [optional, setOptional] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const copy = CONSENT_MODAL_COPY.en;
  const sections = copy.sections.map(heading => [heading, sectionDetails[heading]]);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!mounted) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    dialog.current?.showModal();
    document.body.style.overflow = "hidden";
    box.current?.focus();
    const node = box.current;
    if (node && node.scrollHeight <= node.clientHeight + 2) setRead(true);
    return () => {
      dialog.current?.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [mounted]);
  if (!mounted) return null;
  return createPortal(
    <dialog ref={dialog} lang="en" className="privacy-modal" aria-labelledby="privacy-modal-title"
      onCancel={event => { event.preventDefault(); onCancel?.(); }}
      onKeyDown={event => {
        if (event.key !== "Tab") return;
        const stops = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]'));
        const first = stops[0], last = stops[stops.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <header className="privacy-modal__header">
        <div><span className="privacy-kicker">Privacy choice</span>
          <h2 id="privacy-modal-title" className="privacy-modal__title">{copy[variant].title}</h2></div>
      </header>
      <p className="privacy-modal__notice">Privacy notice · {NOTICE_VERSION}</p>
      <div className="privacy-modal__reading" data-unread={!read}>
        <div ref={box} className="privacy-modal__scroll" role="region" lang="en" tabIndex={0}
          aria-label="Privacy notice details"
          onScroll={e=>{const el=e.currentTarget;if(el.scrollTop+el.clientHeight>=el.scrollHeight-4)setRead(true)}}>
          {sections.map(([heading, detail]) => <section className="privacy-modal__section" key={heading}><h3>{heading}</h3><p>{detail}</p></section>)}
          <p className="privacy-copy">{CONDUCT_PRIVACY_NOTICE}</p>
          <p className="privacy-copy">Read the full <a href="/privacy" target="_blank" rel="noreferrer">Privacy Notice</a> for more information.</p>
          <p className="privacy-modal__age">{copy[variant].age}</p>
        </div>
        {!read && <p className="privacy-modal__cue" role="status">Scroll to continue ↓</p>}
      </div>
      <footer className="privacy-modal__footer" lang="en">
        <label className="privacy-choice privacy-modal__choice"><input type="checkbox" checked={optional} disabled={optionalSharingUnavailable} onChange={e=>setOptional(e.target.checked)}/>
          <span className="privacy-choice__label">Share my profile with sponsors for jobs, internships and study abroad
            <span className="privacy-choice__hint">{optionalSharingUnavailable ? "Not available for participants under 18." : "Optional · Not available for participants under 18."}</span></span>
        </label>
        <div className="privacy-modal__actions">
          <button className="btn-builder-white privacy-button" type="button" onClick={onCancel}>{variant === "member" ? "Not now" : "Cancel"}</button>
          <button className="btn-builder-orange privacy-button privacy-button--primary" type="button" disabled={!read} onClick={()=>onAgree({optionalOpportunities:optional})}>I agree &amp; continue</button>
        </div>
      </footer>
    </dialog>, document.body,
  );
}
