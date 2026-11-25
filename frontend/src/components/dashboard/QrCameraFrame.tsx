import './qr-camera-frame.css';

interface QrCameraFrameProps {
  id: string;
  open: boolean;
  loading: boolean;
}

export default function QrCameraFrame({ id, open, loading }: QrCameraFrameProps) {
  if (!open) return null;

  return (
    <div className="dashboard-qr-camera">
      {loading && <p role="status">Opening camera…</p>}
      <div id={id} />
    </div>
  );
}
