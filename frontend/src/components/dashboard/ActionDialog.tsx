import React, { useId } from 'react';
import ModalPortal from './ModalPortal';

interface ActionDialogProps {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  maxWidth?: string;
}

export default function ActionDialog({
  title, description, children, onClose, busy = false, maxWidth,
}: ActionDialogProps) {
  const titleId = useId();

  return (
    <ModalPortal isOpen onClose={() => { if (!busy) onClose(); }} labelledBy={titleId} maxWidth={maxWidth}>
      <div className="dashboard-action-dialog">
        <div className="dashboard-action-dialog-header">
          <h2 id={titleId} className="dashboard-panel-title">{title}</h2>
          <button type="button" className="btn-builder-white" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button>
        </div>
        {description && <p className="dashboard-panel-copy">{description}</p>}
        {children}
      </div>
    </ModalPortal>
  );
}
