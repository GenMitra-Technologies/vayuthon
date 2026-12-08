import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';

export function useQrCamera(
  elementId: string,
  onScan: (text: string) => void,
  onError: () => void,
) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const previousCleanup = useRef(Promise.resolve());
  const reportScan = useEffectEvent(onScan);
  const reportError = useEffectEvent(onError);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let decoded = false;
    let scanner: Html5Qrcode | undefined;
    const start = async () => {
      await previousCleanup.current;
      if (cancelled) return;

      const { Html5Qrcode } = await import('html5-qrcode');
      if (cancelled) return;
      scanner = new Html5Qrcode(elementId);
      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (width, height) => {
            // Leave a visible edge around the guide on narrow or short camera previews.
            const size = Math.max(50, Math.min(220, Math.floor(Math.min(width, height) * 0.8)));
            return { width: size, height: size };
          },
        },
        (text) => {
          if (cancelled || decoded) return;
          decoded = true;
          setOpen(false);
          reportScan(text);
        },
        () => undefined,
      );
      if (!cancelled) setLoading(false);
    };

    const pending = start().catch(() => {
      if (cancelled || decoded) return;
      setOpen(false);
      reportError();
    });

    return () => {
      cancelled = true;
      previousCleanup.current = pending.then(async () => {
        if (!scanner) return;
        try {
          if (scanner.isScanning) await scanner.stop();
        } finally {
          scanner.clear();
        }
      }).catch(() => undefined);
    };
  }, [elementId, open]);

  return {
    open,
    loading: open && loading,
    start: () => {
      setLoading(true);
      setOpen(true);
    },
    close: () => setOpen(false),
  };
}
