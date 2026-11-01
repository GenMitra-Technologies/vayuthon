import React, { useEffect, useRef, useState } from "react";
import { CONSENT_MODAL_COPY, NOTICE_VERSION } from "../../../../shared/consent";
import { createPortal } from "react-dom";
import "./privacy.css";
export default function ConsentModal({ variant, onAgree, onCancel }: { variant: "adult_captain" | "member"; onAgree: (input: { optionalOpportunities: boolean }) => void; onCancel?: () => void }) {
  const [mounted, setMounted] = useState(false);
  const [read, setRead] = useState(false), [optional, setOptional] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const copy = CONSENT_MODAL_COPY.en;
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { if (!mounted) return; box.current?.focus(); const node=box.current; if (node && node.scrollHeight <= node.clientHeight + 2) setRead(true); }, [mounted]);
  if (!mounted) return null;
  return createPortal(<div className="privacy-modal-scrim" role="dialog" aria-modal="true" aria-label="Privacy consent" onKeyDown={e=>{if(e.key==='Escape')onCancel?.()}}><section className="privacy-modal"><header className="privacy-modal__header"><div><span className="privacy-kicker">Privacy choice</span><h2 className="privacy-modal__title">{copy[variant].title}</h2></div></header><p className="privacy-modal__notice">TODO: legal review · {NOTICE_VERSION}</p><div ref={box} className="privacy-modal__scroll" onScroll={e=>{const el=e.currentTarget;if(el.scrollTop+el.clientHeight>=el.scrollHeight-4)setRead(true)}} tabIndex={0}>{copy.sections.map((heading:string)=><section className="privacy-modal__section" key={heading}><h3>{heading}</h3><p>TODO: legal review. VAYUTHON uses the minimum registration and participation information needed to operate the event. See <a href="/privacy" target="_blank" rel="noreferrer">Privacy Notice</a>.</p></section>)}<p className="privacy-modal__age">{copy[variant].age}</p></div><label className="privacy-choice privacy-modal__choice"><input type="checkbox" checked={optional} onChange={e=>setOptional(e.target.checked)}/><span className="privacy-choice__label">Share my profile with sponsors for jobs, internships and study abroad <span className="privacy-choice__hint">Optional · Not available for players under 18.</span></span></label><div className="privacy-modal__actions"><button className="privacy-button privacy-button--quiet" type="button" onClick={onCancel}>Cancel</button><button className="privacy-button privacy-button--primary" type="button" disabled={!read} onClick={()=>onAgree({optionalOpportunities:optional})}>I agree &amp; continue</button></div></section></div>, document.body);
}
