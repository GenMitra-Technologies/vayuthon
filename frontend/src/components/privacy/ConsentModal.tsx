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
const teluguSections = [
  ["మేము సేకరించే సమాచారం", "VAYUTHON కోసం GenMitra Innovations LLP మీ పేరు, సంప్రదింపు వివరాలు, కళాశాల, జట్టు మరియు ప్రాజెక్ట్ సమాచారాన్ని సేకరిస్తుంది."],
  ["సమాచారాన్ని ఎందుకు ఉపయోగిస్తాము", "నమోదు, కార్యక్రమ ప్రవేశం, పాల్గొనడం, కార్యక్రమ సమాచారాన్ని తెలియజేయడం మరియు ధృవపత్రాల జారీ కోసం ఈ వివరాలను ఉపయోగిస్తాము."],
  ["కార్యక్రమంలో ఫోటోలు మరియు వీడియోలు", "మీ అంగీకారంలో మీరు కనిపించే కార్యక్రమ ఫోటోలు మరియు వీడియోలను ప్రసారాలు, ప్రచారం కోసం ఉపయోగించడానికి అనుమతి ఉంటుంది."],
  ["మీ కళాశాలతో సమాచారం పంచుకోవడం", "గుర్తింపు మరియు హాజరు కోసం మీరు పాల్గొన్న సమాచారాన్ని మీ కళాశాలతో పంచుకోవడానికి మీ అంగీకారం ఉంటుంది."],
  ["ఇంకెవరు చూడగలరు", "కార్యక్రమ నిర్వహణకు అవసరమైన సమాచారాన్ని అధీకృత సిబ్బంది మరియు నిర్వహణ భాగస్వాములు ఉపయోగిస్తారు. దిగువ ఐచ్ఛిక ఎంపికను ఎంచుకుంటే, మీ ప్రొఫైల్ మరియు సంప్రదింపు వివరాలను ఉద్యోగ, విద్య మరియు విదేశీ విద్య భాగస్వాములతో కూడా పంచుకోవచ్చు."],
  ["సమాచారాన్ని ఎంతకాలం ఉంచుతాము", "కార్యక్రమ నిర్వహణ మరియు ధృవపత్రాల జారీ కోసం సమాచారాన్ని ఉంచుతాము. లావాదేవీల రికార్డులు మరియు చట్టపరంగా అవసరమైన ఇతర రికార్డులను వర్తించే బాధ్యతల కోసం ఉంచవచ్చు."],
  ["అంగీకారాన్ని ఎలా ఉపసంహరించుకోవాలి", "మీ నమోదిత ఈమెయిల్‌తో సైన్ ఇన్ చేసి Dashboard → Profile → My Privacy లో మీ ఎంపికలను మార్చవచ్చు లేదా ఉపసంహరించుకోవచ్చు. కార్యక్రమ నిర్వహణకు ఇచ్చిన అంగీకారాన్ని ఉపసంహరిస్తే అవసరమైన కార్యకలాపాలకు మించి పాల్గొనడం ఆగిపోతుంది. ఇప్పటికే పంచుకున్న ప్రతుల గురించి నిర్వాహకులను సంప్రదించండి."],
  ["సంప్రదించండి", "గోప్యత గురించి ప్రశ్నలు లేదా మీ సమాచారాన్ని చూడటం, సరిచేయడం లేదా తొలగించడం కోసం vayuthon@genmitra.com ను సంప్రదించండి."],
];

export default function ConsentModal({ variant, onAgree, onCancel }: {
  variant: "adult_captain" | "member";
  onAgree: (input: { optionalOpportunities: boolean }) => void;
  onCancel?: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [read, setRead] = useState(false), [optional, setOptional] = useState(false);
  const [language, setLanguage] = useState<"en" | "te">("en");
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const copy = CONSENT_MODAL_COPY.en;
  const te = language === "te";
  const sections = te ? teluguSections : copy.sections.map(heading => [heading, sectionDetails[heading]]);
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
    <dialog ref={dialog} className="privacy-modal" aria-labelledby="privacy-modal-title"
      onCancel={event => { event.preventDefault(); onCancel?.(); }}>
      <header className="privacy-modal__header">
        <div><span className="privacy-kicker">{te ? "గోప్యతా ఎంపిక" : "Privacy choice"}</span>
          <h2 id="privacy-modal-title" className="privacy-modal__title">{te ? "గోప్యత మరియు పాల్గొనడం" : copy[variant].title}</h2></div>
        <button type="button" className="btn-builder-white privacy-button" aria-label={te ? "Read in English" : "తెలుగులో చదవండి"}
          onClick={() => setLanguage(te ? "en" : "te")}>{te ? "English" : "తెలుగు"}</button>
      </header>
      <p className="privacy-modal__notice">{te ? "గోప్యతా నోటీసు" : "Privacy notice"} · {NOTICE_VERSION}</p>
      <div className="privacy-modal__reading" data-unread={!read}>
        <div ref={box} className="privacy-modal__scroll" lang={language} tabIndex={0}
          aria-label={te ? "గోప్యతా నోటీసు వివరాలు" : "Privacy notice details"}
          onScroll={e=>{const el=e.currentTarget;if(el.scrollTop+el.clientHeight>=el.scrollHeight-4)setRead(true)}}>
          {sections.map(([heading, detail]) => <section className="privacy-modal__section" key={heading}><h3>{heading}</h3><p>{detail}</p></section>)}
          <p className="privacy-copy">{te ? "మరిన్ని వివరాలకు పూర్తి " : "Read the full "}<a href="/privacy" target="_blank" rel="noreferrer">{te ? "గోప్యతా నోటీసు" : "Privacy Notice"}</a>{te ? " చదవండి." : " for more information."}</p>
          <p className="privacy-modal__age">{te ? `${variant === "adult_captain" ? "నాకు 18 సంవత్సరాలు లేదా అంతకంటే ఎక్కువ వయస్సు ఉంది." : "నాకు 13 సంవత్సరాలు లేదా అంతకంటే ఎక్కువ వయస్సు ఉంది."} 13–17 సంవత్సరాల పాల్గొనేవారికి స్వాగతం. 18 సంవత్సరాల లోపు పాల్గొనేవారికి కార్యక్రమంలో ఫోన్ ద్వారా తల్లిదండ్రుల అనుమతి అవసరం. 13 సంవత్సరాల లోపు వారు పాల్గొనలేరు.` : copy[variant].age}</p>
        </div>
        {!read && <p className="privacy-modal__cue" role="status">{te ? "కొనసాగించడానికి చివరి వరకు చదవండి ↓" : "Scroll to continue ↓"}</p>}
      </div>
      <footer className="privacy-modal__footer" lang={language}>
        <label className="privacy-choice privacy-modal__choice"><input type="checkbox" checked={optional} onChange={e=>setOptional(e.target.checked)}/>
          <span className="privacy-choice__label">{te ? "ఉద్యోగాలు, ఇంటర్న్‌షిప్‌లు మరియు విదేశీ విద్య కోసం నా ప్రొఫైల్‌ను స్పాన్సర్లతో పంచుకోండి" : "Share my profile with sponsors for jobs, internships and study abroad"}
            <span className="privacy-choice__hint">{te ? "ఐచ్ఛికం · 18 సంవత్సరాల లోపు పాల్గొనేవారికి అందుబాటులో లేదు." : "Optional · Not available for participants under 18."}</span></span>
        </label>
        <div className="privacy-modal__actions">
          <button className="btn-builder-white privacy-button" type="button" onClick={onCancel}>{te ? "రద్దు" : "Cancel"}</button>
          <button className="btn-builder-orange privacy-button privacy-button--primary" type="button" disabled={!read} onClick={()=>onAgree({optionalOpportunities:optional})}>{te ? "అంగీకరించి కొనసాగించండి" : "I agree & continue"}</button>
        </div>
      </footer>
    </dialog>, document.body,
  );
}
