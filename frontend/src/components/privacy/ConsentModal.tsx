import React, { useEffect, useRef, useState } from "react";
import { CONSENT_MODAL_COPY, NOTICE_VERSION } from "../../../../shared/consent";
import { createPortal } from "react-dom";
import "./privacy.css";

const sectionDetails: Record<string, string> = {
  "What we collect": "GenMitra Innovations LLP collects your name, contact details, college, team and project information for VAYUTHON.",
  "Why": "We use this information to manage registration, event entry and participation, communicate event updates and issue certificates.",
  "Photos and video at the event": "Your agreement includes permission to use event photos and video featuring you in event broadcasts and publicity.",
  "Sharing with your college": "Your agreement includes sharing your participation information with your college for recognition and attendance.",
  "Who else can see it": "Authorized event staff and operational partners use information needed to run the event. If you enable optional sharing below, your profile and contact details may also be shared with hiring, education and study abroad partners.",
  "How long we keep it": "Information is retained for event administration and certificate issuance. Transaction records and other legally required records may be retained to meet applicable obligations.",
  "How to withdraw": "Sign in with your registered email and open Dashboard → Profile → My Privacy to change or withdraw your choices. Withdrawing event processing stops participation beyond essential operations. For copies already shared, contact the organizers for follow-up.",
  "Contact vayuthon@genmitra.com": "For privacy questions or requests to access, correct or delete your information, contact vayuthon@genmitra.com.",
};
export default function ConsentModal({ variant, onAgree, onCancel }: { variant: "adult_captain" | "member"; onAgree: (input: { optionalOpportunities: boolean }) => void; onCancel?: () => void }) {
  const [mounted, setMounted] = useState(false);
  const [read, setRead] = useState(false), [optional, setOptional] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const copy = CONSENT_MODAL_COPY.en;
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { if (!mounted) return; box.current?.focus(); const node=box.current; if (node && node.scrollHeight <= node.clientHeight + 2) setRead(true); }, [mounted]);
  if (!mounted) return null;
  return createPortal(<div className="privacy-modal-scrim" role="dialog" aria-modal="true" aria-label="Privacy consent" onKeyDown={e=>{if(e.key==='Escape')onCancel?.()}}><section className="privacy-modal"><header className="privacy-modal__header"><div><span className="privacy-kicker">Privacy choice</span><h2 className="privacy-modal__title">{copy[variant].title}</h2></div></header><p className="privacy-modal__notice">Privacy notice · {NOTICE_VERSION}</p><div ref={box} className="privacy-modal__scroll" onScroll={e=>{const el=e.currentTarget;if(el.scrollTop+el.clientHeight>=el.scrollHeight-4)setRead(true)}} tabIndex={0}>{copy.sections.map((heading:string)=><section className="privacy-modal__section" key={heading}><h3>{heading}</h3><p>{sectionDetails[heading]}</p></section>)}<p className="privacy-copy">Read the full <a href="/privacy" target="_blank" rel="noreferrer">Privacy Notice</a> for more information.</p><p className="privacy-modal__age">{copy[variant].age}</p></div><label className="privacy-choice privacy-modal__choice"><input type="checkbox" checked={optional} onChange={e=>setOptional(e.target.checked)}/><span className="privacy-choice__label">Share my profile and contact details with hiring and education partners for additional job, internship and study abroad opportunities. <span className="privacy-choice__hint">Optional · This choice is separate from the paid internship awarded to qualifying winners. Leave it unchecked if you do not want additional opportunity sharing. Available only to participants aged 18 or older.</span></span></label><div className="privacy-modal__actions"><button className="privacy-button privacy-button--quiet" type="button" onClick={onCancel}>Cancel</button><button className="privacy-button privacy-button--primary" type="button" disabled={!read} onClick={()=>onAgree({optionalOpportunities:optional})}>I agree &amp; continue</button></div></section></div>, document.body);
}
