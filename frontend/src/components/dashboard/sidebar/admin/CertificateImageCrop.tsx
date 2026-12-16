import { useEffect, useId, useRef, useState } from 'react';

const edges = ['Top', 'Right', 'Bottom', 'Left'] as const;
type Edge = typeof edges[number];
const empty = { Top: 0, Right: 0, Bottom: 0, Left: 0 };
const opposite: Record<Edge, Edge> = { Top: 'Bottom', Right: 'Left', Bottom: 'Top', Left: 'Right' };
const mime = /^data:(image\/(?:png|jpeg|webp));base64,/i;

export function CertificateImageCrop({ source, label, maxBytes, onApply, onDismiss }: {
  source: string; label: string; maxBytes: number; onApply: (source: string) => string | void; onDismiss: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const [trim, setTrim] = useState(empty);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const changed = edges.some(edge => trim[edge] > 0);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  const apply = () => {
    const original = image.current;
    const type = source.match(mime)?.[1]?.toLowerCase();
    if (!original?.naturalWidth || !type) return;
    const { naturalWidth: w, naturalHeight: h } = original;
    const x = Math.min(w - 1, Math.floor(w * trim.Left / 100));
    const y = Math.min(h - 1, Math.floor(h * trim.Top / 100));
    const width = Math.max(1, Math.ceil(w * (100 - trim.Right) / 100) - x);
    const height = Math.max(1, Math.ceil(h * (100 - trim.Bottom) / 100) - y);
    try {
      const canvas = document.createElement('canvas');
      // Bound output memory while preserving up to 300 DPI at the certificate's print size.
      const scale = Math.min(1, 3600 / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error();
      context.drawImage(original, x, y, width, height, 0, 0, canvas.width, canvas.height);
      const cropped = canvas.toDataURL(type, .92);
      const payload = cropped.split(',')[1];
      const bytes = payload ? payload.length * .75 - (payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0) : 0;
      if (!mime.test(cropped) || !bytes) throw new Error();
      if (bytes > maxBytes) {
        setError('The cropped image exceeds the artwork limit. Trim more or start with a smaller image.');
        return;
      }
      const saveError = onApply(cropped);
      if (saveError) setError(saveError);
    } catch {
      setError('Could not crop this image. Try a smaller PNG, JPEG, or WebP.');
    }
  };

  return <dialog ref={dialog} className="certificate-editor__crop" aria-labelledby={id} onCancel={event => {
    event.preventDefault(); onDismiss();
  }}>
    <h4 id={id}>Crop {label}</h4>
    <p>Adjust each edge. Only the outlined area will be kept.</p>
    <div className="certificate-editor__crop-preview">
      <div>
        <img ref={image} src={source} alt={label + ' crop preview'} onLoad={() => setReady(true)}
          onError={() => setError('Could not open this image. Upload a valid PNG, JPEG, or WebP.')} />
        {ready && <span aria-hidden="true" style={{ inset: edges.map(edge => trim[edge] + '%').join(' ') }} />}
      </div>
    </div>
    <div className="certificate-editor__field-grid">
      {edges.map(edge => <label className="certificate-editor__field" key={edge}>
        <span>Trim {edge.toLowerCase()} · {trim[edge]}%</span>
        <input aria-label={'Trim ' + edge.toLowerCase()} type="range" min={0} max={95 - trim[opposite[edge]]}
          value={trim[edge]} disabled={!ready}
          onChange={event => { setTrim({ ...trim, [edge]: Number(event.currentTarget.value) }); setError(''); }} />
      </label>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="certificate-editor__crop-actions">
      <button type="button" className="btn-builder-white" disabled={!changed} onClick={() => { setTrim(empty); setError(''); }}>Reset</button>
      <button type="button" className="btn-builder-white" autoFocus onClick={onDismiss}>Cancel</button>
      <button type="button" className="btn-builder" disabled={!ready || !changed} onClick={apply}>Apply crop</button>
    </div>
  </dialog>;
}
