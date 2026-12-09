import { useId, useRef, useState } from 'react';
import { buildCrmOutreachDraft, outreachEmailHref, outreachWhatsAppHref } from '../../../../../shared/crm-outreach';
import { crmContactChannels, type CrmContactChannel } from '../../../../../shared/crm-follow-up';
import { registrationFollowUpLabels, type RegistrationFollowUpStage } from '../../../../../shared/registration-follow-up';

type Props = {
  stage: RegistrationFollowUpStage;
  email?: string;
  phone?: string;
  blocked?: string;
};
export default function CrmOutreach({ stage, email, phone, blocked }: Props) {
  const [channel, setChannel] = useState<CrmContactChannel>('whatsapp');
  const [custom, setCustom] = useState<Partial<Record<CrmContactChannel, { subject: string; body: string }>>>({});
  const [copyMessage, setCopyMessage] = useState('');
  const panelId = useId();
  const draftField = useRef<HTMLTextAreaElement>(null);
  const draft = custom[channel] ?? buildCrmOutreachDraft(stage, channel);
  const setDraft = (patch: Partial<typeof draft>) => {
    setCustom(previous => ({ ...previous, [channel]: { ...draft, ...patch } }));
    setCopyMessage('');
  };
  const href = draft.body.trim() ? (channel === 'email' ? outreachEmailHref(email, draft.subject, draft.body)
    : channel === 'whatsapp' ? outreachWhatsAppHref(phone, draft.body) : null) : null;
  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(draft.body);
      setCopyMessage('Draft text copied. Nothing was sent or logged.');
    } catch {
      draftField.current?.focus();
      draftField.current?.select();
      setCopyMessage('Copy isn’t available here. The draft text is selected so you can copy it manually.');
    }
  };
  return <details className="helpdesk-lead-section crm-outreach" aria-label="Outreach drafts">
    <summary>Outreach drafts <span>{registrationFollowUpLabels[stage]}</span></summary>
    {blocked ? <p>{blocked}</p> : <div className="crm-outreach-content">
      <p>Edit this draft before using it. Opening or copying it won’t send or log anything. After contact, record it under Follow-up.</p>
      <label htmlFor={`${panelId}-channel`}>Outreach channel<select id={`${panelId}-channel`} className="dashboard-control" value={channel}
        onChange={event => { setChannel(event.target.value as CrmContactChannel); setCopyMessage(''); }}>
        {Object.entries(crmContactChannels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {channel === 'email' && <label htmlFor={`${panelId}-subject`}>Email subject<input id={`${panelId}-subject`} className="dashboard-control" value={draft.subject}
        maxLength={160} onChange={event => setDraft({ subject: event.target.value })} /></label>}
      <label htmlFor={`${panelId}-text`}>{channel === 'call' ? 'Call script' : 'Draft message'}<textarea ref={draftField} id={`${panelId}-text`}
        className="dashboard-control" value={draft.body} maxLength={1600} rows={5} onChange={event => setDraft({ body: event.target.value })} /></label>
      {channel !== 'call' && !href && draft.body.trim() && <p>No valid {channel === 'email' ? 'email address' : 'WhatsApp number'} on file. You can still copy the draft.</p>}
      <div className="helpdesk-contact-actions">
        <button type="button" className="btn-builder-white" disabled={!draft.body.trim()} onClick={() => void copyDraft()}>{channel === 'call' ? 'Copy script' : 'Copy message'}</button>
        {href && (channel === 'whatsapp'
          ? <a className="btn-builder-white" href={href} target="_blank" rel="noopener noreferrer">Open WhatsApp draft</a>
          : <a className="btn-builder-white" href={href}>Open email draft</a>)}
        {custom[channel] && <button type="button" className="btn-builder-white" onClick={() => {
          setCustom(previous => ({ ...previous, [channel]: undefined })); setCopyMessage('');
        }}>Reset template</button>}
      </div>
      {copyMessage && <p role="status">{copyMessage}</p>}
    </div>}
  </details>;
}
