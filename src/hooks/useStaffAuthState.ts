import { useState, useEffect } from 'react';
import { sessionAuth } from '../lib/sessionAuth';

/**
 * Shared reactive staff authentication state hook synced with sessionAuth
 * and `sabay_auth_changed` / `sabay_auth_expired` window events.
 */
export function useStaffAuthState(): boolean {
  const [isStaffAuthenticated, setIsStaffAuthenticated] = useState<boolean>(() =>
    sessionAuth.isAuthenticated()
  );

  useEffect(() => {
    const handleAuthChange = () => {
      setIsStaffAuthenticated(sessionAuth.isAuthenticated());
    };
    window.addEventListener('sabay_auth_changed', handleAuthChange);
    window.addEventListener('sabay_auth_expired', handleAuthChange);
    return () => {
      window.removeEventListener('sabay_auth_changed', handleAuthChange);
      window.removeEventListener('sabay_auth_expired', handleAuthChange);
    };
  }, []);

  return isStaffAuthenticated;
}
