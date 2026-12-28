const BANNER_ID = 'firestore-assertion-recovery-banner';

let hasHandledAssertion = false;

function extractErrorMessage(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object') {
    const err = error as Record<string, any>;
    if (typeof err.message === 'string' && err.message) return err.message;
    if (err.error && typeof err.error.message === 'string') return err.error.message;
  }
  return '';
}

/**
 * Detects fatal Firebase Firestore SDK internal assertion failures (e.g. ID: ca9 / b815)
 * that permanently poison the tab's AsyncQueue until a full page reload.
 */
export function isFirestoreInternalAssertionError(error: unknown): boolean {
  const msg = extractErrorMessage(error);
  if (!msg) return false;
  return (
    msg.includes('FIRESTORE') &&
    msg.includes('INTERNAL ASSERTION FAILED') &&
    (/\(ID:\s*(ca9|b815)\b/i.test(msg) || /Unexpected state/i.test(msg))
  );
}

function mountRecoveryBanner(onReload?: () => void): void {
  if (typeof document === 'undefined' || !document.body) return;
  if (document.getElementById(BANNER_ID)) return;

  const banner = document.createElement('div');
  banner.id = BANNER_ID;
  banner.setAttribute('role', 'alert');
  banner.setAttribute('aria-live', 'assertive');
  banner.style.cssText = [
    'position:fixed',
    'top:16px',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:2147483647',
    'display:flex',
    'align-items:center',
    'gap:12px',
    'max-width:calc(100vw - 24px)',
    'padding:12px 16px',
    'border-radius:12px',
    'background:#1c1917',
    'color:#fef3c7',
    'border:1px solid rgba(245,158,11,0.55)',
    'box-shadow:0 12px 32px rgba(0,0,0,0.55)',
    'font-family:system-ui,-apple-system,sans-serif',
    'font-size:13px',
    'font-weight:700',
  ].join(';');

  const text = document.createElement('span');
  text.textContent = '⚠️ 即時同步連線發生內部異常，為避免漏單請重新整理頁面。';

  const reloadBtn = document.createElement('button');
  reloadBtn.id = 'firestore-assertion-reload-btn';
  reloadBtn.type = 'button';
  reloadBtn.textContent = '立即重新整理';
  reloadBtn.style.cssText = [
    'padding:6px 12px',
    'border-radius:8px',
    'border:none',
    'background:#E5B453',
    'color:#0F0F0F',
    'font-weight:900',
    'font-size:12px',
    'cursor:pointer',
    'white-space:nowrap',
  ].join(';');
  reloadBtn.addEventListener('click', () => {
    if (onReload) {
      onReload();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  });

  const dismissBtn = document.createElement('button');
  dismissBtn.id = 'firestore-assertion-dismiss-btn';
  dismissBtn.type = 'button';
  dismissBtn.textContent = '稍後';
  dismissBtn.style.cssText = [
    'padding:6px 10px',
    'border-radius:8px',
    'border:1px solid rgba(255,255,255,0.2)',
    'background:transparent',
    'color:rgba(255,255,255,0.75)',
    'font-weight:700',
    'font-size:12px',
    'cursor:pointer',
    'white-space:nowrap',
  ].join(';');
  dismissBtn.addEventListener('click', () => {
    banner.remove();
  });

  banner.appendChild(text);
  banner.appendChild(reloadBtn);
  banner.appendChild(dismissBtn);
  document.body.appendChild(banner);
}

/**
 * Handles fatal Firestore SDK internal assertion errors once per page lifecycle:
 * deduplicates cascading b815 storms, logs once, dispatches telemetry event,
 * and shows a non-blocking reload prompt banner.
 */
export function handleFirestoreAssertionError(error: unknown, onReload?: () => void): boolean {
  if (!isFirestoreInternalAssertionError(error)) return false;

  if (hasHandledAssertion) {
    return true;
  }
  hasHandledAssertion = true;

  const message = extractErrorMessage(error);
  console.error('[Firestore Recovery] Fatal Firestore SDK internal assertion detected; prompting reload:', message);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sabay_firestore_assertion_fatal', { detail: { message } }));
  }
  mountRecoveryBanner(onReload);
  return true;
}

/** @internal Reset module state for isolated unit tests */
export function resetFirestoreAssertionGuardForTests(): void {
  hasHandledAssertion = false;
  if (typeof document !== 'undefined') {
    document.getElementById(BANNER_ID)?.remove();
  }
}
