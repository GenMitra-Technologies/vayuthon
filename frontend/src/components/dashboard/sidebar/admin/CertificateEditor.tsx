import CertificateDesignLibrary from './CertificateDesignLibrary';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { certificateLayerBox, createCertificateSvg, defaultCertificateTemplate, specialAwardTemplate, programCertificateTemplate, type ProgramCertificateDesign, type CertificateTemplate } from '../../../../utils/certificate-svg';
import './certificate-editor.css';
import { parseCertificateDraft } from '../../../../utils/certificate-draft';
import { CertificateImageCrop } from './CertificateImageCrop';
import { designFonts as fontOptions, designThemes as certificateThemes } from './design-presets';

const defaultsByKey = Object.fromEntries(defaultCertificateTemplate.elements.map(element => [element.key, element]));
type CertificateRole = 'participant' | 'winner' | 'special_award';
const winnerVariant = (base: CertificateTemplate): CertificateTemplate => ({
  ...base,
  title: 'Certificate of Achievement',
  subtitle: 'AWARDED FOR OUTSTANDING PERFORMANCE',
  description: 'In recognition of an exceptional solution and a top-place finish at VAYUTHON.',
  elements: base.elements.map(item => item.key === 'title'
    ? { ...item, text: 'Certificate of Achievement' }
    : item.key === 'subtitle' ? { ...item, text: 'AWARDED FOR OUTSTANDING PERFORMANCE' }
      : item.key === 'description' ? { ...item, text: 'In recognition of an exceptional solution and a top-place finish at VAYUTHON.' } : item),
});
type ImageLayer = NonNullable<CertificateTemplate['images']>[number];
type ResizeOrigin = { key: string; handle: string; pointerX: number; pointerY: number; box: { x: number; y: number; width: number; height: number }; align?: 'start' | 'middle' | 'end'; size?: number };

type CustomEditorScope = { id: string; name: string; onClose: () => void; onSaved: (revision: number) => void };

export default function CertificateEditor({ apiBase, token, custom }: { apiBase: string; token: string; custom?: CustomEditorScope }) {
  const customId = custom?.id;
  const customRevision = useRef<number | null>(null);
  const [customName, setCustomName] = useState(custom?.name || '');
  const designUrl = `${apiBase}/api/admin/certificate-programs/${customId}/design`;
  const templateUrl = `${apiBase}/api/admin/certificate-template`;
  const [template, setTemplate] = useState<CertificateTemplate>(defaultCertificateTemplate);
  const templateRef = useRef(template);
  const [activeRole, setActiveRole] = useState<CertificateRole>('participant');
  const variantsRef = useRef<Record<CertificateRole, CertificateTemplate>>({ participant: defaultCertificateTemplate, winner: winnerVariant(defaultCertificateTemplate), special_award: specialAwardTemplate(defaultCertificateTemplate) });
  const undoStack = useRef<CertificateTemplate[]>([]);
  const redoStack = useRef<CertificateTemplate[]>([]);
  const draggingRef = useRef(false);
  const [historyCount, setHistoryCount] = useState({ undo: 0, redo: 0 });
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [configReady, setConfigReady] = useState(false);
  const [importing, setImporting] = useState(false);
  const [crop, setCrop] = useState<{ source: string; label: string; imageKey?: string } | null>(null);
  const [selectedKey, setSelectedKey] = useState('text:name');
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [showSafeArea, setShowSafeArea] = useState(true);
  const [includeBleed, setIncludeBleed] = useState(true);
  const [includeCropMarks, setIncludeCropMarks] = useState(true);
  const [openSections, setOpenSections] = useState({ layer: true, theme: true, colors: false, artwork: false });
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragMode, setDragMode] = useState<'move' | 'resize'>('move');
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const resizeOrigin = useRef<ResizeOrigin | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(customId ? designUrl : templateUrl, {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || data.success !== true) throw new Error();
        return data;
      }).then(data => {
        if (controller.signal.aborted) return;
        if (customId) {
          if (!Number.isSafeInteger(data.program?.revision)) throw new Error();
          const initial = programCertificateTemplate(data.program as ProgramCertificateDesign);
          const next: CertificateTemplate = data.design || {
            ...initial,
            elements: initial.elements.map(item => item.key === 'edition'
              ? { ...item, text: '{{reference}}' } : item),
            qrCode: { enabled: true, x: 1036, y: 654, size: 90, color: '#0B0F19', background: '#FFFFFF', caption: false },
          };
          customRevision.current = data.program.revision;
          setCustomName(data.program.name);
          templateRef.current = next; setTemplate(next);
          setConfigReady(true);
          return;
        }
        setConfigReady(true);
        const saved = data.certificate_template;
        if (!saved) return;
        const normalize = (value: any): CertificateTemplate => {
        const elements = (value.elements || defaultCertificateTemplate.elements).map((item: any) => {
          const fallback: any = { ...(defaultsByKey[item.key] || {}) };
          if (item.text === undefined && item.key === 'title') fallback.text = value.title || fallback.text;
          if (item.text === undefined && item.key === 'description') fallback.text = value.description || fallback.text;
          if (item.text === undefined && item.key === 'issuer') fallback.text = value.issuer || fallback.text;
          if (item.text === undefined && item.key === 'subtitle') fallback.text = value.subtitle || fallback.text;
          return { ...fallback, ...item };
        });
        return { ...defaultCertificateTemplate, ...value, elements };
        };
        const isVariantSet = saved.participant && saved.winner;
        const legacy = normalize(saved);
        const nextVariants = isVariantSet
          ? { participant: normalize(saved.participant), winner: normalize(saved.winner), special_award: saved.special_award ? normalize(saved.special_award) : specialAwardTemplate(normalize(saved.winner)) }
          : { participant: legacy, winner: winnerVariant(legacy), special_award: specialAwardTemplate(legacy) };
        variantsRef.current = nextVariants;
        const next = nextVariants.participant;
        templateRef.current = next; setTemplate(next);
      }).catch(() => { if (!controller.signal.aborted) setMessage('Could not load the saved certificate template.'); });
    return () => controller.abort();
  }, [token, customId, designUrl, templateUrl]);

  const patch = (updates: Partial<CertificateTemplate>, replace = false) => {
    const current = templateRef.current;
    if (!draggingRef.current) undoStack.current = [...undoStack.current, current].slice(-50);
    if (!draggingRef.current) redoStack.current = [];
    const next = replace ? updates as CertificateTemplate : { ...current, ...updates };
    templateRef.current = next; variantsRef.current = { ...variantsRef.current, [activeRole]: next }; setTemplate(next);
    setHistoryCount({ undo: undoStack.current.length, redo: redoStack.current.length });
  };
  const applyTheme = (theme: typeof certificateThemes[number]) => {
    const current = templateRef.current;
    const elements = current.elements.map(item => ({
      ...item,
      color: item.color === current.primary ? theme.primary : item.color === current.accent ? theme.accent : item.color,
    }));
    const qrCode = current.qrCode ? { ...current.qrCode, color: theme.primary, background: theme.paper } : undefined;
    patch({ themeId: theme.id, primary: theme.primary, accent: theme.accent, paper: theme.paper, frame: theme.frame, borderStyle: theme.borderStyle, elements, qrCode });
  };
  const undo = () => {
    if (!undoStack.current.length) return;
    redoStack.current = [...redoStack.current, templateRef.current].slice(-50);
    const previous = undoStack.current.pop()!;
    templateRef.current = previous; setTemplate(previous);
    variantsRef.current = { ...variantsRef.current, [activeRole]: previous };
    setHistoryCount({ undo: undoStack.current.length, redo: redoStack.current.length });
  };
  const redo = () => {
    if (!redoStack.current.length) return;
    undoStack.current = [...undoStack.current, templateRef.current].slice(-50);
    const next = redoStack.current.pop()!;
    templateRef.current = next; setTemplate(next);
    variantsRef.current = { ...variantsRef.current, [activeRole]: next };
    setHistoryCount({ undo: undoStack.current.length, redo: redoStack.current.length });
  };
  const selectedTextKey = selectedKey.startsWith('text:') ? selectedKey.slice(5) : '';
  const selectedImageKey = selectedKey.startsWith('image:') ? selectedKey.slice(6) : '';
  const selected = template.elements.find(item => item.key === selectedTextKey);
  const selectedImage = template.images?.find(item => item.key === selectedImageKey);
  const selectedQr = selectedKey === 'qr:verify' && template.qrCode?.enabled ? template.qrCode : undefined;
  const updateElement = (updates: Partial<CertificateTemplate['elements'][number]>) => {
    if (selected) patch({ elements: template.elements.map(item => item.key === selected.key ? { ...item, ...updates } : item) });
  };
  const updateImage = (updates: Partial<ImageLayer>) => {
    if (selectedImage) patch({ images: (template.images || []).map(item => item.key === selectedImage.key ? { ...item, ...updates } : item) });
  };
  const toggleSection = (section: keyof typeof openSections) => setOpenSections(current => ({ ...current, [section]: !current[section] }));
  const selectRole = (role: CertificateRole) => {
    if (role === activeRole) return;
    variantsRef.current = { ...variantsRef.current, [activeRole]: templateRef.current };
    const next = variantsRef.current[role];
    templateRef.current = next;
    setTemplate(next);
    setActiveRole(role);
    setSelectedKey('text:name');
    undoStack.current = []; redoStack.current = [];
    setHistoryCount({ undo: 0, redo: 0 });
  };
  const loadNamedDesign = (draft: CertificateTemplate) => {
    if (JSON.stringify(customId ? draft : { ...variantsRef.current, [activeRole]: draft }).length > 5_000_000) {
      setMessage('This draft would put all saved designs over 5 MB.');
      return false;
    }
    patch(draft, true);
    setSelectedKey(draft.elements.some(element => element.key === 'name') ? 'text:name' : '');
    setMessage('Saved design loaded as a draft. The live design has not changed.');
    return true;
  };
  const loadDraft = async (file?: File) => {
    if (!file || !configReady || importing || saving) return;
    if (file.size > 5_000_000) { setMessage('Choose a certificate draft under 5 MB.'); return; }
    setImporting(true);
    try {
      const draft = parseCertificateDraft(await file.text());
      if (JSON.stringify(customId ? draft : { ...variantsRef.current, [activeRole]: draft }).length > 5_000_000) {
        throw new Error('This draft would put all saved designs over 5 MB.');
      }
      patch(draft);
      setSelectedKey('text:name');
      setMessage('Draft loaded for this certificate type. Review it before selecting Save design.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not open this certificate draft.');
    } finally { setImporting(false); }
  };
  const save = async () => {
    if (!configReady) return;
    setSaving(true); setMessage('');
    try {
      if (customId) {
        const response = await fetch(designUrl, {
          method: 'PUT', headers: {
            'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ revision: customRevision.current, design: templateRef.current }),
        });
        const data = await response.json();
        if (!response.ok || data.success !== true || !Number.isSafeInteger(data.revision)) {
          throw new Error(data.error || 'Unable to save design.');
        }
        customRevision.current = data.revision;
        custom?.onSaved(data.revision);
        setMessage('Design saved for future assignments. Previously issued certificates are unchanged.');
        return;
      }
      const response = await fetch(templateUrl, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ certificate_template: { ...variantsRef.current } }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save template.');
      setMessage('Template saved. New certificate downloads will use this design.');
    } catch (error: any) { setMessage(error.message || 'Unable to save template.'); }
    finally { setSaving(false); }
  };
  const move = (event: React.MouseEvent<SVGSVGElement>, key: string) => {
    const box = event.currentTarget.getBoundingClientRect();
    const pointerX = (event.clientX - box.left) * 1200 / box.width;
    const pointerY = (event.clientY - box.top) * 850 / box.height;
    if (dragMode === 'resize' && resizeOrigin.current) {
      const origin = resizeOrigin.current;
      const dx = pointerX - origin.pointerX; const dy = pointerY - origin.pointerY;
      const left = origin.box.x + (origin.handle.includes('w') ? dx : 0);
      const right = origin.box.x + origin.box.width + (origin.handle.includes('e') ? dx : 0);
      const top = origin.box.y + (origin.handle.includes('n') ? dy : 0);
      const bottom = origin.box.y + origin.box.height + (origin.handle.includes('s') ? dy : 0);
      const width = Math.max(40, Math.min(1140, right - left));
      const height = Math.max(12, Math.min(700, bottom - top));
      if (key === 'qr:verify') {
        const horizontal = origin.handle.includes('e') ? dx : origin.handle.includes('w') ? -dx : 0;
        const vertical = origin.handle.includes('s') ? dy : origin.handle.includes('n') ? -dy : 0;
        const change = horizontal && vertical ? (horizontal + vertical) / 2 : horizontal || vertical;
        const size = Math.max(80, Math.min(400, origin.box.width + change));
        const qr = templateRef.current.qrCode!;
        patch({ qrCode: { ...qr, size, x: Math.max(0, Math.min(1200 - size, origin.box.x + (origin.handle.includes('w') ? origin.box.width - size : 0))), y: Math.max(0, Math.min(850 - size - (qr.caption ? 20 : 0), origin.box.y + (origin.handle.includes('n') ? origin.box.height - size : 0))) } });
      } else if (key.startsWith('image:')) {
        patch({ images: (templateRef.current.images || []).map(item => item.key === key.slice(6) ? { ...item, x: Math.max(0, left), y: Math.max(0, top), width, height } : item) });
      } else {
        const item = templateRef.current.elements.find(layer => layer.key === key.slice(5));
        if (!item) return;
        const x = item.align === 'start' ? left : item.align === 'end' ? right : (left + right) / 2;
        patch({ elements: templateRef.current.elements.map(layer => layer.key === item.key ? { ...layer, x: Math.max(30, Math.min(1170, x)), y: Math.max(50, Math.min(805, item.y + top - origin.box.y)), width, height } : layer) });
      }
      return;
    }
    const x = Math.max(20, Math.min(1180, Math.round((event.clientX - box.left) * 1200 / box.width) - dragOffset.x));
    const y = Math.max(20, Math.min(830, Math.round((event.clientY - box.top) * 850 / box.height) - dragOffset.y));
    if (key === 'qr:verify' && templateRef.current.qrCode) {
      const qr = templateRef.current.qrCode;
      patch({ qrCode: { ...qr, x: Math.max(0, Math.min(1200 - qr.size, x)), y: Math.max(0, Math.min(850 - qr.size - (qr.caption ? 20 : 0), y)) } });
    } else if (key.startsWith('image:')) patch({ images: (templateRef.current.images || []).map(item => item.key === key.slice(6) ? { ...item, x, y } : item) });
    else patch({ elements: template.elements.map(item => item.key === key.slice(5) ? { ...item, x, y } : item) });
  };
  const beginDrag = (event: React.MouseEvent<SVGRectElement>, key: string, x: number, y: number) => {
    event.preventDefault();
    undoStack.current = [...undoStack.current, templateRef.current].slice(-50); redoStack.current = [];
    draggingRef.current = true; setHistoryCount({ undo: undoStack.current.length, redo: 0 });
    setSelectedKey(key); setDragKey(key); setDragMode('move'); resizeOrigin.current = null;
    const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
    setDragOffset({ x: (event.clientX - bounds.left) * 1200 / bounds.width - x, y: (event.clientY - bounds.top) * 850 / bounds.height - y });
  };
  const beginResize = (event: React.MouseEvent<SVGRectElement>, key: string, handle: string, box: ResizeOrigin['box'], align?: ResizeOrigin['align']) => {
    event.preventDefault(); event.stopPropagation();
    undoStack.current = [...undoStack.current, templateRef.current].slice(-50); redoStack.current = [];
    draggingRef.current = true; setHistoryCount({ undo: undoStack.current.length, redo: 0 });
    setSelectedKey(key); setDragKey(key); setDragMode('resize');
    const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
    resizeOrigin.current = { key, handle, box, align, pointerX: (event.clientX - bounds.left) * 1200 / bounds.width, pointerY: (event.clientY - bounds.top) * 850 / bounds.height };
  };
  const addQrCode = () => {
    if (template.qrCode?.enabled) { setSelectedKey('qr:verify'); return; }
    patch({ qrCode: { enabled: true, x: 1000, y: 660, size: 120, color: template.primary, background: '#FFFFFF', caption: true } });
    setSelectedKey('qr:verify');
  };
  const endDrag = () => { draggingRef.current = false; resizeOrigin.current = null; setDragKey(null); };
  const addText = () => {
    const key = `custom-${Date.now()}`;
    patch({ elements: [...template.elements, { key, text: 'Your text', x: 600, y: 550, size: 24, width: 800, height: 100, align: 'middle', color: template.primary, fontFamily: 'Georgia', weight: '400', italic: false, rotation: 0 }] });
    setSelectedKey(`text:${key}`);
  };
  const addImage = (kind: 'logo' | 'sponsor' | 'signature', file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 750_000) { setMessage('Use a PNG, JPEG, or WebP image under 750 KB.'); return; }
    if ((template.images?.length || 0) >= 12) { setMessage('A certificate can contain up to 12 logo images.'); return; }
    const currentBytes = (template.backgroundImage?.length || 0) * .75 + (template.images || []).reduce((sum, item) => sum + item.src.length * .75, 0);
    if (currentBytes + file.size > 3_600_000) { setMessage('Remove or resize an existing image to stay under the saved artwork limit.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const key = `${kind}-${Date.now()}`;
      const position = kind === 'logo' ? { x: 70, y: 70, width: 180, height: 90 }
        : kind === 'sponsor' ? { x: 900, y: 700, width: 180, height: 90 }
          : { x: 820, y: 610, width: 220, height: 90 };
      const images = [...(template.images || []), { key, label: file.name.replace(/\.[^.]+$/, ''), kind, src: String(reader.result), ...position, opacity: 1 } as ImageLayer];
      patch({ images }); setSelectedKey(`image:${key}`);
    };
    reader.readAsDataURL(file);
  };
  const removeSelected = () => {
    if (selectedQr) { patch({ qrCode: { ...selectedQr, enabled: false } }); setSelectedKey('text:name'); return; }
    if (selectedImage) {
      const images = (template.images || []).filter(item => item.key !== selectedImage.key);
      patch({ images }); setSelectedKey(images.length ? `image:${images[0].key}` : `text:${template.elements[0]?.key || ''}`); return;
    }
    if (!selected) return;
    const elements = template.elements.filter(item => item.key !== selected.key);
    patch({ elements }); setSelectedKey(elements.length ? `text:${elements[0].key}` : '');
  };
  const moveLayer = (direction: -1 | 1) => {
    if (selectedImage) {
      const images = [...(template.images || [])]; const index = images.findIndex(item => item.key === selectedImage.key); const next = index + direction;
      if (next >= 0 && next < images.length) { [images[index], images[next]] = [images[next], images[index]]; patch({ images }); }
      return;
    }
    const index = template.elements.findIndex(item => item.key === selected?.key); const next = index + direction;
    if (index >= 0 && next >= 0 && next < template.elements.length) {
      const elements = [...template.elements]; [elements[index], elements[next]] = [elements[next], elements[index]]; patch({ elements });
    }
  };
  const setArtwork = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_000_000) { setMessage('Use a PNG, JPEG, or WebP background under 1 MB.'); return; }
    const reader = new FileReader(); reader.onload = () => patch({
      backgroundImage: String(reader.result), backgroundMode: 'template',
      backgroundImageRect: { x: 0, y: 0, width: 1200, height: 850, opacity: 1 },
    }); reader.readAsDataURL(file);
  };
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.in';
  const previewCredential = customId
    ? { id: 'PREVIEW-NOT-VALID', recipient_name: 'Aarav Kumar', award_title: customName, role: 'custom',
      certificate_type: 'custom' as const, program_design: {
        title: template.title, subtitle: template.subtitle, description: template.description,
        theme: 'classic' as const, reference: 'Sample programme reference', layout: template,
      } }
    : activeRole === 'winner'
    ? { id: 'VAYU-2026-W1-DEMO', recipient_name: 'Aarav Kumar', award_title: '1st Place Winner · Grand Prize', track: 'Open Innovation', squad_name: 'The Builders', role: 'winner' }
    : activeRole === 'special_award'
      ? { id: 'VAYU-2026-SA-DEMO', recipient_name: 'Aarav Kumar', award_title: 'Best Hardware', track: 'Open Innovation', squad_name: 'The Builders', role: 'special_award' }
    : { id: 'VAYU-2026-DEMO', recipient_name: 'Aarav Kumar', award_title: 'Official Participant & Solution Builder', track: 'Open Innovation', squad_name: 'The Builders', role: 'participant' };
  const preview = useMemo(() => createCertificateSvg(previewCredential, new URL(`/verify?id=${previewCredential.id}`, currentOrigin).toString(), template), [template, currentOrigin, activeRole, customId, customName]);
  const createPrintSvg = (colorMode: 'rgb' | 'cmyk' = 'rgb') => createCertificateSvg(
    previewCredential,
    new URL(`/verify?id=${previewCredential.id}`, currentOrigin).toString(),
    templateRef.current,
    { printReady: true, bleed: includeBleed, cropMarks: includeCropMarks, colorMode },
  );
  const downloadPrintSvg = () => {
    const blob = new Blob([createPrintSvg()], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `VAYUTHON-${activeRole}-certificate-print-3508x2480.svg`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const downloadCmykSvg = () => {
    const blob = new Blob([createPrintSvg('cmyk')], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `VAYUTHON-${activeRole}-certificate-print-CMYK.svg`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const downloadOnlinePng = () => {
    const sourceUrl = URL.createObjectURL(new Blob([preview], { type: 'image/svg+xml;charset=utf-8' }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200; canvas.height = 850;
      canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(sourceUrl);
      canvas.toBlob(blob => {
        if (!blob) { setMessage('Could not create the online PNG preview.'); return; }
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `VAYUTHON-${activeRole}-certificate-online-1200x850.png`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    };
    image.onerror = () => { URL.revokeObjectURL(sourceUrl); setMessage('Could not render the online PNG. Check that imported artwork is valid.'); };
    image.src = sourceUrl;
  };
  const printPdf = () => {
    const popup = window.open('', '_blank');
    if (!popup) { setMessage('Allow pop-ups to open the print dialog, then choose Save as PDF.'); return; }
    const pad = includeCropMarks ? 40 : includeBleed ? 12 : 0;
    const pageWidthMm = ((1200 + pad * 2) * 297 / 1200).toFixed(2);
    const pageHeightMm = ((850 + pad * 2) * 210 / 850).toFixed(2);
    popup.document.title = `VAYUTHON ${activeRole} certificate`;
    popup.document.head.innerHTML = `<style>@page{size:${pageWidthMm}mm ${pageHeightMm}mm;margin:0}html,body{width:100%;height:100%;margin:0}svg{display:block;width:100%;height:100%}</style>`;
    popup.document.body.innerHTML = createPrintSvg();
    popup.setTimeout(() => popup.print(), 250);
  };
  const textBox = (item: CertificateTemplate['elements'][number]) => {
    const sample = (item.text || '').replace(/\{\{\s*(name|award|track|squad|id|date|edition|verifyUrl|reference)\s*\}\}/gi, (_token, field: string) => ({ name: 'Aarav Kumar', award: 'Official Participant & Solution Builder', track: 'Open Innovation', squad: 'The Builders', id: 'VAYU-2026-DEMO', date: '19 December 2026', edition: '2026', reference: 'Sample programme reference', verifyurl: 'https://vayuthon.in/verify?id=VAYU-2026-DEMO' } as Record<string, string>)[field.toLowerCase()] || '');
    return certificateLayerBox(item, sample || defaultsByKey[item.key]?.text || '');
  };
  const selectedBox = selected ? textBox(selected) : selectedImage ? { x: selectedImage.x, y: selectedImage.y, width: selectedImage.width, height: selectedImage.height } : selectedQr ? { x: selectedQr.x, y: selectedQr.y, width: selectedQr.size, height: selectedQr.size } : null;
  const resizeHandles = selectedBox ? [
    ['nw', selectedBox.x, selectedBox.y], ['n', selectedBox.x + selectedBox.width / 2, selectedBox.y], ['ne', selectedBox.x + selectedBox.width, selectedBox.y],
    ['e', selectedBox.x + selectedBox.width, selectedBox.y + selectedBox.height / 2], ['se', selectedBox.x + selectedBox.width, selectedBox.y + selectedBox.height],
    ['s', selectedBox.x + selectedBox.width / 2, selectedBox.y + selectedBox.height], ['sw', selectedBox.x, selectedBox.y + selectedBox.height], ['w', selectedBox.x, selectedBox.y + selectedBox.height / 2],
  ] as const : [];
  const setBackgroundRect = (key: 'x' | 'y' | 'width' | 'height' | 'opacity', value: number) => patch({ backgroundImageRect: { x: 25, y: 25, width: 1150, height: 800, opacity: .32, ...template.backgroundImageRect, [key]: value } });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      const target = event.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.closest('dialog'))) return;
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return <section className="certificate-editor">
    <header className="certificate-editor__header">
      <div><div className="certificate-editor__eyebrow">// CERTIFICATE DESIGN STUDIO</div><h3>{customId ? customName : 'Certificate templates'}</h3><p>{customId
        ? 'Arrange the certificate on the canvas. Saving applies to future assignments of this type only.'
        : 'Create designs for participation, podium winners, and special awards. Choose a certificate type, then arrange and style its content directly on the canvas.'}</p></div>
      <div className="badge-actions">
        {custom && <button type="button" className="btn-builder-white" disabled={saving || importing} onClick={custom.onClose}>Back to custom types</button>}
        <label className="certificate-editor__field">Import editable draft
          <input type="file" accept=".json,application/json" disabled={!configReady || saving || importing}
            onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void loadDraft(file); }} />
        </label>
        <button className="certificate-editor__save" type="button" disabled={!configReady || saving || importing} onClick={save}>{saving ? 'Saving…' : 'Save design'}</button>
      </div>
    </header>
    {!customId && <><div className="certificate-editor__role-tabs" role="tablist" aria-label="Certificate type">
      <button type="button" role="tab" aria-selected={activeRole === 'participant'} disabled={importing} onClick={() => selectRole('participant')}>
        <span className="certificate-editor__role-icon" aria-hidden="true">◎</span><span className="certificate-editor__role-copy"><strong>Participation</strong><small>For every eligible builder, including podium winners.</small></span><span className="certificate-editor__role-check" aria-hidden="true">{activeRole === 'participant' ? '✓' : ''}</span>
      </button>
      <button type="button" role="tab" aria-selected={activeRole === 'winner'} disabled={importing} onClick={() => selectRole('winner')}>
        <span className="certificate-editor__role-icon" aria-hidden="true">★</span><span className="certificate-editor__role-copy"><strong>Achievement</strong><small>For published podium winners; includes their rank and prize.</small></span><span className="certificate-editor__role-check" aria-hidden="true">{activeRole === 'winner' ? '✓' : ''}</span>
      </button>
      <button type="button" role="tab" aria-selected={activeRole === 'special_award'} disabled={importing} onClick={() => selectRole('special_award')}>
        <span className="certificate-editor__role-icon" aria-hidden="true">✦</span><span className="certificate-editor__role-copy"><strong>Special Award</strong><small>For approved teams receiving a special award.</small></span><span className="certificate-editor__role-check" aria-hidden="true">{activeRole === 'special_award' ? '✓' : ''}</span>
      </button>
    </div>

    <CertificateDesignLibrary apiBase={apiBase} token={token} kind={activeRole} template={template}
      ready={configReady && !saving && !importing} onLoad={loadNamedDesign} /></>}

    {customId && !configReady ? <p role={message ? 'alert' : 'status'}>{message || 'Loading certificate design…'}</p> : <>
    <div className="certificate-editor__print-tools" aria-label="Print setup">
      <strong>PRINT SETUP</strong>
      <label><input type="checkbox" checked={showSafeArea} onChange={event => setShowSafeArea(event.target.checked)} /> Show 10 mm safe area</label>
      <label><input type="checkbox" checked={includeBleed} onChange={event => setIncludeBleed(event.target.checked)} /> 3 mm bleed</label>
      <label><input type="checkbox" checked={includeCropMarks} onChange={event => setIncludeCropMarks(event.target.checked)} /> Crop marks</label>
      <button type="button" className="certificate-editor__print-action" onClick={downloadOnlinePng}>Download online PNG · 1200 × 850</button>
      <button type="button" className="certificate-editor__print-action" onClick={downloadPrintSvg}>Download print SVG · 3508 × 2480</button>
      <button type="button" className="certificate-editor__print-action" onClick={downloadCmykSvg}>Download CMYK SVG</button>
      <button type="button" className="certificate-editor__print-action" onClick={printPdf}>Print / Save PDF · RGB</button>
      <small>CMYK SVG encodes vector colors as device-CMYK; imported PNG artwork and browser PDFs keep RGB. Use a CMYK-aware print app and the profile requested by your printer.</small>
    </div>

    <div className={`certificate-editor__workspace ${inspectorCollapsed ? 'certificate-editor__workspace--collapsed' : ''}`}>
      <div className="certificate-editor__canvas-column">
        <div className="certificate-editor__toolbar">
          <div className="certificate-editor__toolbar-group" aria-label="Add to certificate">
            <span className="certificate-editor__toolbar-label">ADD TO CERTIFICATE</span>
            <button type="button" title="Add a text layer" className="certificate-editor__tool-button certificate-editor__tool-button--accent" onClick={addText}><span className="certificate-editor__tool-icon">T</span><span>Text</span></button>
            <label title="Upload an organization logo" className="certificate-editor__tool-button certificate-editor__file-button"><span className="certificate-editor__tool-icon">▧</span><span>Logo</span><input aria-label="Choose organization logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { addImage('logo', e.target.files?.[0]); e.currentTarget.value = ''; }} /></label>
            <label title="Upload a sponsor logo" className="certificate-editor__tool-button certificate-editor__file-button"><span className="certificate-editor__tool-icon">☆</span><span>Sponsor</span><input aria-label="Choose sponsor logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { addImage('sponsor', e.target.files?.[0]); e.currentTarget.value = ''; }} /></label>
            <label title="Upload a signature image" className="certificate-editor__tool-button certificate-editor__file-button"><span className="certificate-editor__tool-icon">✍</span><span>Signature</span><input aria-label="Choose signature image" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { addImage('signature', e.target.files?.[0]); e.currentTarget.value = ''; }} /></label>
            <button type="button" title={template.qrCode?.enabled ? 'Select the verification QR code' : 'Add a QR code linking to verification'} className={`certificate-editor__tool-button ${template.qrCode?.enabled ? 'is-active' : ''}`} onClick={addQrCode}><span className="certificate-editor__tool-icon">▦</span><span>{template.qrCode?.enabled ? 'QR code' : 'QR code'}</span></button>
          </div>
          <div className="certificate-editor__toolbar-group certificate-editor__toolbar-group--edit" aria-label="Edit selected layer">
            <span className="certificate-editor__toolbar-label">EDIT</span>
            <button type="button" title="Undo · Ctrl/⌘ Z" className="certificate-editor__tool-button" disabled={!historyCount.undo} onClick={undo}><span className="certificate-editor__tool-icon">↶</span><span>Undo</span></button>
            <button type="button" title="Redo · Ctrl/⌘ Shift Z" className="certificate-editor__tool-button" disabled={!historyCount.redo} onClick={redo}><span className="certificate-editor__tool-icon">↷</span><span>Redo</span></button>
            <button type="button" title="Delete selected layer" className="certificate-editor__tool-button certificate-editor__tool-button--delete" disabled={!selected && !selectedImage && !selectedQr} onClick={removeSelected}><span className="certificate-editor__tool-icon">×</span><span>Delete</span></button>
            {selected && <button type="button" aria-pressed={!!selected.autoExpand} title="Let this text box grow to fit its content" className={`certificate-editor__tool-button ${selected.autoExpand ? 'is-active' : ''}`} onClick={() => updateElement({ autoExpand: !selected.autoExpand })}><span className="certificate-editor__tool-icon">↕</span><span>Auto fit</span></button>}
            <button type="button" aria-expanded={!inspectorCollapsed} aria-controls="certificate-editor-inspector" title={inspectorCollapsed ? 'Show settings panel' : 'Hide settings panel'} className="certificate-editor__tool-button" onClick={() => setInspectorCollapsed(value => !value)}><span className="certificate-editor__tool-icon">{inspectorCollapsed ? '‹' : '›'}</span><span>{inspectorCollapsed ? 'Show settings' : 'Hide settings'}</span></button>
          </div>
          <span className="certificate-editor__canvas-size">Master&nbsp; 3508 × 2480 px · A4 landscape</span>
        </div>
        <div className="certificate-editor__stage">
          <svg viewBox="0 0 1200 850" onMouseMove={event => { if (dragKey) move(event, dragKey); }} onMouseUp={endDrag} onMouseLeave={endDrag}>
            <image href={`data:image/svg+xml,${encodeURIComponent(preview)}`} width="1200" height="850" />
            {showSafeArea && <rect x="41" y="41" width="1118" height="768" className="certificate-editor__safe-area" aria-label="10 millimetre print-safe area" />}
            {template.elements.map(item => { const box = textBox(item); return <rect key={item.key} {...box} className={selectedKey === `text:${item.key}` ? 'is-selected' : ''} onMouseDown={event => beginDrag(event, `text:${item.key}`, item.x, item.y)} />; })}
            {(template.images || []).map(item => <rect key={item.key} x={item.x} y={item.y} width={item.width} height={item.height} className={selectedKey === `image:${item.key}` ? 'is-selected' : ''} onMouseDown={event => beginDrag(event, `image:${item.key}`, item.x, item.y)} />)}
            {template.qrCode?.enabled && <rect x={template.qrCode.x} y={template.qrCode.y} width={template.qrCode.size} height={template.qrCode.size} className={selectedKey === 'qr:verify' ? 'is-selected' : ''} onMouseDown={event => beginDrag(event, 'qr:verify', template.qrCode!.x, template.qrCode!.y)} />}
            {resizeHandles.map(([handle, x, y]) => <rect key={`resize-${handle}`} x={x - 7} y={y - 7} width="14" height="14" rx="2" className="resize-handle" style={{ cursor: `${handle}-resize` }} onMouseDown={event => beginResize(event, selectedKey, handle, selectedBox!, selected?.align)} />)}
          </svg>
        </div>
        <div className="certificate-editor__canvas-note">Drag a layer to move it. Pull its orange edge or corner handles to resize it, like Canva. Use the settings panel for precise adjustments.</div>
        {message && <div className={`certificate-editor__notice ${/^(Template|Design) saved/.test(message) ? 'is-success' : ''}`} role="status">{message}</div>}
      </div>

      {!inspectorCollapsed && <aside id="certificate-editor-inspector" className="certificate-editor__inspector">
        <section className="certificate-editor__group">
          <div className="certificate-editor__group-heading"><button type="button" className="certificate-editor__section-toggle" aria-expanded={openSections.layer} onClick={() => toggleSection('layer')}><span>01</span><h4>Selected layer</h4><b>{openSections.layer ? '−' : '+'}</b></button><div className="certificate-editor__layer-actions"><button type="button" title="Move layer up" onClick={() => moveLayer(-1)}>↑</button><button type="button" title="Move layer down" onClick={() => moveLayer(1)}>↓</button><button type="button" title="Delete layer" disabled={!selected && !selectedImage && !selectedQr} onClick={removeSelected}>×</button></div></div>
          {openSections.layer && <div className="certificate-editor__group-content">
          <label className="certificate-editor__field">Layer<select value={selectedKey} onChange={e => setSelectedKey(e.target.value)}><optgroup label="Text">{template.elements.map(item => <option key={item.key} value={`text:${item.key}`}>{item.key.startsWith('custom-') ? (item.text || 'Custom text') : item.key}</option>)}</optgroup><optgroup label="Logos, sponsors and signatures">{(template.images || []).map(item => <option key={item.key} value={`image:${item.key}`}>{item.kind === 'sponsor' ? 'Sponsor · ' : item.kind === 'signature' ? 'Signature · ' : 'Logo · '}{item.label}</option>)}</optgroup>{template.qrCode?.enabled && <optgroup label="Verification"><option value="qr:verify">Certificate verification QR</option></optgroup>}</select></label>
          {selected && <>
            <label className="certificate-editor__field">Text<textarea rows={3} value={selected.text ?? defaultsByKey[selected.key]?.text ?? ''} onChange={e => updateElement({ text: e.target.value })} /></label>
            <div className="certificate-editor__field-grid">
              <label className="certificate-editor__field">X<input type="number" min="0" max="1200" value={selected.x} onChange={e => updateElement({ x: Number(e.target.value) })} /></label>
              <label className="certificate-editor__field">Y<input type="number" min="0" max="850" value={selected.y} onChange={e => updateElement({ y: Number(e.target.value) })} /></label>
              <label className="certificate-editor__field">Size<input type="number" min="6" max="120" value={selected.size} onChange={e => updateElement({ size: Number(e.target.value) })} /></label>
              <label className="certificate-editor__field">Text width<input type="number" min="40" max="1140" value={selected.width || 1100} onChange={e => updateElement({ width: Number(e.target.value) })} /></label>
              <label className="certificate-editor__field">Text box height<input type="number" min="12" max="700" value={selected.height || Math.max(44, selected.size * 3)} onChange={e => updateElement({ height: Number(e.target.value) })} /></label>
            </div>
            <label className="certificate-editor__expand-option"><input type="checkbox" checked={!!selected.autoExpand} onChange={e => updateElement({ autoExpand: e.target.checked })} /><span><strong>Expand to fit text</strong><small>Grow the text box for all lines, up to the certificate edge.</small></span></label>
            <div className="certificate-editor__field-grid">
              <label className="certificate-editor__field">Font<select value={selected.fontFamily || 'Georgia'} onChange={e => updateElement({ fontFamily: e.target.value })}>{fontOptions.map(font => <option key={font}>{font}</option>)}</select></label>
              <label className="certificate-editor__field">Align<select value={selected.align} onChange={e => updateElement({ align: e.target.value as 'start' | 'middle' | 'end' })}><option value="start">Left</option><option value="middle">Center</option><option value="end">Right</option></select></label>
            </div>
            <details className="certificate-editor__advanced"><summary>More typography</summary>
              <div className="certificate-editor__field-grid">
                <label className="certificate-editor__field">Rotation<input type="number" min="-180" max="180" value={selected.rotation || 0} onChange={e => updateElement({ rotation: Number(e.target.value) })} /></label>
                <label className="certificate-editor__field">Letter spacing<input type="number" min="-10" max="50" step="0.5" value={selected.letterSpacing || 0} onChange={e => updateElement({ letterSpacing: Number(e.target.value) })} /></label>
                <label className="certificate-editor__field">Line spacing<input type="number" min="1" max="200" value={selected.lineHeight || Math.round(selected.size * 1.2)} onChange={e => updateElement({ lineHeight: Number(e.target.value) })} /></label>
                <label className="certificate-editor__field">Opacity<input type="number" min="0" max="1" step="0.05" value={selected.opacity ?? 1} onChange={e => updateElement({ opacity: Number(e.target.value) })} /></label>
              </div>
              <div className="certificate-editor__text-style"><label><input type="checkbox" checked={selected.weight === '700'} onChange={e => updateElement({ weight: e.target.checked ? '700' : '400' })} /> Bold</label><label><input type="checkbox" checked={!!selected.italic} onChange={e => updateElement({ italic: e.target.checked })} /> Italic</label><label className="certificate-editor__swatch">Text color<input type="color" value={selected.color || template.primary} onChange={e => updateElement({ color: e.target.value })} /></label></div>
            </details>
            <div className="certificate-editor__hint">Dynamic text: {'{{name}}'} · {'{{award}}'} · {'{{track}}'} · {'{{squad}}'} · {'{{id}}'} · {'{{date}}'} · {'{{verifyUrl}}'}</div>
          </>}
          {selectedQr && <>
            <div className="certificate-editor__image-label">Verification QR · encodes this certificate’s unique verification link</div>
            <div className="certificate-editor__field-grid"><label className="certificate-editor__field">X<input type="number" min="0" max={1175 - selectedQr.size} value={selectedQr.x} onChange={e => patch({ qrCode: { ...selectedQr, x: Math.max(0, Math.min(1175 - selectedQr.size, Number(e.target.value))) } })} /></label><label className="certificate-editor__field">Y<input type="number" min="0" max={810 - selectedQr.size - (selectedQr.caption ? 22 : 0)} value={selectedQr.y} onChange={e => patch({ qrCode: { ...selectedQr, y: Math.max(0, Math.min(810 - selectedQr.size - (selectedQr.caption ? 22 : 0), Number(e.target.value))) } })} /></label><label className="certificate-editor__field">Size<input type="number" min="80" max="400" value={selectedQr.size} onChange={e => { const size = Math.max(80, Math.min(400, Number(e.target.value))); patch({ qrCode: { ...selectedQr, size, x: Math.min(selectedQr.x, 1175 - size), y: Math.min(selectedQr.y, 810 - size - (selectedQr.caption ? 22 : 0)) } }); }} /></label></div>
            <div className="certificate-editor__text-style"><label className="certificate-editor__swatch">QR color<input type="color" value={selectedQr.color} onChange={e => patch({ qrCode: { ...selectedQr, color: e.target.value } })} /></label><label className="certificate-editor__swatch">Paper<input type="color" value={selectedQr.background} onChange={e => patch({ qrCode: { ...selectedQr, background: e.target.value } })} /></label><label><input type="checkbox" checked={selectedQr.caption} onChange={e => patch({ qrCode: { ...selectedQr, caption: e.target.checked } })} /> Show scan caption</label></div>
          </>}
          {selectedImage && <>
            <div className="certificate-editor__image-label">{selectedImage.kind === 'sponsor' ? 'Sponsor mark' : selectedImage.kind === 'signature' ? 'Signature' : 'Organization logo'}</div>
            {selectedImage.kind === 'signature' && <div className="certificate-editor__hint">Transparent PNG works best for handwritten signatures. Drag or resize it on the canvas, or set exact position and size below.</div>}
            <button type="button" className="certificate-editor__text-button" onClick={() => setCrop({
              source: selectedImage.src, imageKey: selectedImage.key,
              label: selectedImage.kind === 'sponsor' ? 'sponsor mark' : selectedImage.kind === 'signature' ? 'signature' : 'logo',
            })}>Crop image</button>
            <label className="certificate-editor__field">Name<input value={selectedImage.label} maxLength={100} onChange={e => updateImage({ label: e.target.value })} /></label>
            <div className="certificate-editor__field-grid">{(['x', 'y', 'width', 'height', 'opacity'] as const).map(key => <label key={key} className="certificate-editor__field">{key === 'width' ? 'Width' : key === 'height' ? 'Height' : key.toUpperCase()}<input type="number" min="0" max={key === 'opacity' ? 1 : key === 'y' || key === 'height' ? 850 : 1200} step={key === 'opacity' ? .05 : 1} value={selectedImage[key]} onChange={e => updateImage({ [key]: Number(e.target.value) })} /></label>)}</div>
          </>}
          </div>}
        </section>

        <section className="certificate-editor__group"><div className="certificate-editor__group-heading"><button type="button" className="certificate-editor__section-toggle" aria-expanded={openSections.theme} onClick={() => toggleSection('theme')}><span>02</span><h4>Theme</h4><b>{openSections.theme ? '−' : '+'}</b></button></div>{openSections.theme && <div className="certificate-editor__group-content"><div className="certificate-editor__theme-grid">{certificateThemes.map(theme => <button key={theme.id} type="button" aria-pressed={template.themeId === theme.id} className={`certificate-editor__theme-card ${template.themeId === theme.id ? 'is-active' : ''}`} onClick={() => applyTheme(theme)}><span className="certificate-editor__theme-preview" style={{ background: theme.frame, borderColor: theme.accent }}><i style={{ background: theme.paper, borderColor: theme.accent }}><b style={{ background: theme.primary }} /><em style={{ background: theme.accent }} /></i></span><span>{theme.name}</span></button>)}</div></div>}</section>

        <section className="certificate-editor__group"><div className="certificate-editor__group-heading"><button type="button" className="certificate-editor__section-toggle" aria-expanded={openSections.colors} onClick={() => toggleSection('colors')}><span>03</span><h4>Fine-tune colors</h4><b>{openSections.colors ? '−' : '+'}</b></button></div>{openSections.colors && <div className="certificate-editor__group-content"><div className="certificate-editor__color-grid">{(['primary', 'accent', 'paper', 'frame'] as const).map(key => <label key={key} className="certificate-editor__swatch">{key}<input type="color" value={template[key] || '#101d30'} onChange={e => patch({ [key]: e.target.value, themeId: 'custom' })} /></label>)}</div></div>}</section>

        <section className="certificate-editor__group"><div className="certificate-editor__group-heading"><button type="button" className="certificate-editor__section-toggle" aria-expanded={openSections.artwork} onClick={() => toggleSection('artwork')}><span>04</span><h4>Artwork</h4><b>{openSections.artwork ? '−' : '+'}</b></button></div>{openSections.artwork && <div className="certificate-editor__group-content">
          <label className="certificate-editor__field">Import a design (PNG, JPEG, or WebP)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { setArtwork(e.target.files?.[0]); e.currentTarget.value = ''; }} /></label>
          {template.backgroundImage && <>
            <label className="certificate-editor__expand-option"><input type="checkbox" checked={template.backgroundMode === 'template'} onChange={e => patch({ backgroundMode: e.target.checked ? 'template' : 'overlay', backgroundImageRect: e.target.checked ? { x: 0, y: 0, width: 1200, height: 850, opacity: 1 } : { x: 25, y: 25, width: 1150, height: 800, opacity: .32 } })} /><span><strong>Use as full certificate template</strong><small>Place editable names, awards, logos, sponsors, and QR code over this artwork.</small></span></label>
            <div className="certificate-editor__field-grid">{(['x', 'y', 'width', 'height', 'opacity'] as const).map(key => <label key={key} className="certificate-editor__field">Artwork {key}<input type="number" min="0" max={key === 'opacity' ? 1 : 1200} step={key === 'opacity' ? .05 : 1} value={template.backgroundImageRect?.[key] ?? (template.backgroundMode === 'template' ? ({ x: 0, y: 0, width: 1200, height: 850, opacity: 1 }[key]) : ({ x: 25, y: 25, width: 1150, height: 800, opacity: .32 }[key]))} onChange={e => setBackgroundRect(key, Number(e.target.value))} /></label>)}</div>
            <button type="button" className="certificate-editor__text-button" onClick={() => setCrop({
              source: template.backgroundImage!, label: 'background artwork',
            })}>Crop artwork</button>
            <button type="button" className="certificate-editor__text-button" onClick={() => patch({ backgroundImage: '', backgroundImageRect: undefined, backgroundMode: undefined })}>Remove imported design</button>
          </>}
          <div className="certificate-editor__hint">Export your design from Canva, Figma, Illustrator, or another editor as a PNG or JPEG. Upload it here, then position dynamic fields over the artwork.</div>
        </div>}</section>
      </aside>}
    </div>
    {crop && <CertificateImageCrop source={crop.source} label={crop.label}
      maxBytes={Math.min(crop.imageKey ? 750_000 : 1_000_000, 3_600_000 -
        ((crop.imageKey ? template.backgroundImage?.length || 0 : 0) +
          (template.images || []).reduce((sum, item) => sum + (item.key === crop.imageKey ? 0 : item.src.length), 0)) * .75)}
      onDismiss={() => setCrop(null)}
      onApply={source => {
        const current = templateRef.current;
        const update = crop.imageKey
          ? current.images?.some(item => item.key === crop.imageKey && item.src === crop.source)
            ? { images: current.images.map(item => item.key === crop.imageKey ? { ...item, src: source } : item) }
            : null
          : current.backgroundImage === crop.source ? { backgroundImage: source } : null;
        if (!update) return 'This image changed while the crop was open. Cancel and try again.';
        const variants = { ...variantsRef.current, [activeRole]: { ...current, ...update } };
        if (JSON.stringify(customId ? { ...current, ...update } : variants).length > 5_000_000) return 'The saved designs would exceed 5 MB. Trim more or use a smaller image.';
        patch(update);
        setCrop(null);
      }} />}
    </>}
  </section>;
}
