import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const mobileQuery = '(max-width: 960px)';

export default function DashboardResponsiveNavigation({ children }: { children: ReactNode }) {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(mobileQuery).matches);
  const drawer = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia(mobileQuery);
    const sync = () => {
      if (!media.matches && drawer.current?.open) drawer.current.close();
      setMobile(media.matches);
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const trigger = document.getElementById('dashboardWorkspaceMenuButton') as HTMLButtonElement | null;
    const panel = drawer.current;
    if (!mobile || !trigger || !panel) return;
    trigger.hidden = false;
    const open = () => {
      if (panel.open) return;
      panel.showModal();
      trigger.setAttribute('aria-expanded', 'true');
      const activeLink = panel.querySelector<HTMLElement>('.dash-nav-list [aria-current="page"]');
      activeLink?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      closeButton.current?.focus({ preventScroll: true });
    };
    const onClose = () => {
      trigger.setAttribute('aria-expanded', 'false');
      if (window.matchMedia(mobileQuery).matches && trigger.isConnected && !trigger.hidden) {
        trigger.focus({ preventScroll: true });
      }
    };
    trigger.addEventListener('click', open);
    panel.addEventListener('close', onClose);
    return () => {
      trigger.removeEventListener('click', open);
      panel.removeEventListener('close', onClose);
      trigger.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (panel.open) panel.close();
    };
  }, [mobile]);

  const trapTab = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab') return;
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], select:not([disabled]), [tabindex="0"]')]
      .filter(node => node.getClientRects().length > 0 && !node.closest('[hidden], [inert]'));
    const first = stops[0];
    const last = stops.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  if (!mobile) return children;

  return (
    <dialog id="dashboardWorkspaceDrawer" ref={drawer} aria-labelledby="dashboardWorkspaceDrawerTitle"
      className="dashboard-mobile-drawer" onKeyDown={trapTab}
      onClick={(event) => {
        const target = event.target;
        if (target === event.currentTarget || (target instanceof Element
          && target.closest('.dash-nav-list .dashboard-nav-btn, .dash-user-card'))) {
          event.currentTarget.close();
        }
      }}>
      <div className="dashboard-mobile-drawer-top">
        <h2 id="dashboardWorkspaceDrawerTitle">Workspace menu</h2>
        <button ref={closeButton} className="mobile-drawer-close" type="button" aria-label="Close workspace menu"
          onClick={() => drawer.current?.close()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m6 6 12 12M6 18 18 6" />
          </svg>
        </button>
      </div>
      {children}
    </dialog>
  );
}
