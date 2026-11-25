import ActionDialog from './ActionDialog';

export default function ConfirmActionDialog({ title, description, confirmLabel, busy, error, destructive = false, onClose, onConfirm }: {
  title: string;
  description: string;
  confirmLabel: string;
  busy: boolean;
  error: string;
  destructive?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ActionDialog title={title} description={description} maxWidth="460px" busy={busy} onClose={onClose}>
      {error && <p className="dashboard-alert" role="alert">{error}</p>}
      <div className="dashboard-form-actions">
        <button type="button" className="btn-builder-white" data-dialog-initial-focus disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className={destructive ? 'dashboard-danger-button' : 'btn-builder-orange'} disabled={busy} onClick={onConfirm}>
          {busy ? 'Saving…' : confirmLabel}
        </button>
      </div>
    </ActionDialog>
  );
}
