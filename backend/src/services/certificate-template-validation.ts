/** Shared bounds for live certificate layouts and named snapshots. */
export function certificateTemplateError(val: unknown, options: { single?: boolean } = {}): string | null {
  if (!val || typeof val !== 'object' || Array.isArray(val) || JSON.stringify(val).length > 5_000_000) {
    return 'Certificate template must be a valid design under 5 MB.';
  }
  const storedTemplate = val as Record<string, any>;
  if (options.single && ('participant' in storedTemplate || 'winner' in storedTemplate || 'special_award' in storedTemplate)) {
    return 'Save one certificate design at a time.';
  }
  const templates = storedTemplate.participant && storedTemplate.winner
    ? [storedTemplate.participant, storedTemplate.winner, ...('special_award' in storedTemplate ? [storedTemplate.special_award] : [])]
    : [storedTemplate];
  for (const template of templates) {
    if (!template || typeof template !== 'object' || Array.isArray(template)) return 'Certificate template must be a valid design under 5 MB.';
    if (['primary', 'accent', 'paper'].some(color => typeof template[color] !== 'string' || !/^#[0-9a-f]{6}$/i.test(template[color]))) {
      return 'Certificate theme colors must be six digit hex colors.';
    }
    if ((template.frame !== undefined && !/^#[0-9a-f]{6}$/i.test(template.frame)) ||
      (template.borderStyle !== undefined && !['double', 'single', 'minimal'].includes(template.borderStyle)) ||
      (template.backgroundMode !== undefined && !['overlay', 'template'].includes(template.backgroundMode)) ||
      (template.themeId !== undefined && (typeof template.themeId !== 'string' || template.themeId.length > 60))) {
      return 'Certificate theme options are invalid.';
    }
    if (!Array.isArray(template.elements) || template.elements.length > 30 || template.elements.some((item: any) =>
      !item || typeof item.key !== 'string' || !Number.isFinite(item.x) || !Number.isFinite(item.y) ||
      item.x < 0 || item.x > 1200 || item.y < 0 || item.y > 850 || !Number.isFinite(item.size) || item.size < 6 || item.size > 120 ||
      (item.width !== undefined && (!Number.isFinite(item.width) || item.width < 40 || item.width > 1200)) ||
      (item.height !== undefined && (!Number.isFinite(item.height) || item.height < 12 || item.height > 700)) ||
      (item.autoExpand !== undefined && typeof item.autoExpand !== 'boolean') ||
      !['start', 'middle', 'end'].includes(item.align) || (item.text !== undefined && (typeof item.text !== 'string' || item.text.length > 5000)) ||
      (item.color !== undefined && (typeof item.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.color))) ||
      (item.rotation !== undefined && (!Number.isFinite(item.rotation) || item.rotation < -180 || item.rotation > 180)) ||
      (item.letterSpacing !== undefined && (!Number.isFinite(item.letterSpacing) || item.letterSpacing < -10 || item.letterSpacing > 50)) ||
      (item.lineHeight !== undefined && (!Number.isFinite(item.lineHeight) || item.lineHeight < 1 || item.lineHeight > 200)) ||
      (item.opacity !== undefined && (!Number.isFinite(item.opacity) || item.opacity < 0 || item.opacity > 1)) ||
      (item.fontFamily !== undefined && !['Georgia', 'Arial', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New'].includes(item.fontFamily)) ||
      (item.weight !== undefined && !['400', '700'].includes(item.weight)) || (item.italic !== undefined && typeof item.italic !== 'boolean'))) {
      return 'Certificate layout contains invalid text positions.';
    }
    if (template.backgroundImage && (typeof template.backgroundImage !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(template.backgroundImage))) {
      return 'Certificate artwork must be an uploaded PNG, JPEG, or WebP image.';
    }
    if (template.images !== undefined && (!Array.isArray(template.images) || template.images.length > 12 || template.images.some((image: any) =>
      !image || typeof image.key !== 'string' || typeof image.label !== 'string' || image.label.length > 100 ||
      !['logo', 'sponsor', 'signature'].includes(image.kind) || typeof image.src !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(image.src) ||
      !Number.isFinite(image.x) || !Number.isFinite(image.y) || !Number.isFinite(image.width) || !Number.isFinite(image.height) ||
      !Number.isFinite(image.opacity) || image.x < 0 || image.x > 1200 || image.y < 0 || image.y > 850 ||
      image.width < 1 || image.width > 1200 || image.height < 1 || image.height > 850 || image.opacity < 0 || image.opacity > 1))) {
      return 'Certificate logo or sponsor image placement is invalid.';
    }
    if (template.qrCode !== undefined && (!template.qrCode || typeof template.qrCode !== 'object' ||
      typeof template.qrCode.enabled !== 'boolean' || typeof template.qrCode.caption !== 'boolean' ||
      !Number.isFinite(template.qrCode.x) || !Number.isFinite(template.qrCode.y) || !Number.isFinite(template.qrCode.size) ||
      template.qrCode.x < 0 || template.qrCode.x > 1200 || template.qrCode.y < 0 || template.qrCode.y > 850 ||
      template.qrCode.size < 80 || template.qrCode.size > 400 || template.qrCode.x + template.qrCode.size > 1175 ||
      template.qrCode.y + template.qrCode.size + (template.qrCode.caption ? 22 : 0) > 810 ||
      !/^#[0-9a-f]{6}$/i.test(template.qrCode.color || '') || !/^#[0-9a-f]{6}$/i.test(template.qrCode.background || ''))) {
      return 'Certificate QR code settings are invalid.';
    }
    const imageRect = template.backgroundImageRect;
    if (imageRect && (!Number.isFinite(imageRect.x) || !Number.isFinite(imageRect.y) || !Number.isFinite(imageRect.width) || !Number.isFinite(imageRect.height) ||
      !Number.isFinite(imageRect.opacity) || imageRect.x < 0 || imageRect.x > 1200 || imageRect.y < 0 || imageRect.y > 850 ||
      imageRect.width < 1 || imageRect.width > 1200 || imageRect.height < 1 || imageRect.height > 850 || imageRect.opacity < 0 || imageRect.opacity > 1)) {
      return 'Certificate artwork placement is invalid.';
    }
  }
  return null;
}
