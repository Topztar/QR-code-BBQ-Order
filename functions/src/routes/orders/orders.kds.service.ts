import { Firestore } from 'firebase-admin/firestore';
import { KDS_LEASE_DURATION_MS } from '@sabay/shared';

const LEASE_DURATION_MS = KDS_LEASE_DURATION_MS;

function getPresenceDocId(deviceId: string): string {
  const sanitized = String(deviceId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return `device_${sanitized || 'unknown'}`;
}

/**
 * 多站點／多平板協作模式：每台後廚設備獨立維護自己的 kds_presence/device_<id> 租約，
 * 允許多台後廚平板（如炭烤台、湯鍋台、出餐台）同時以 kitchen 角色在線作業，互不踢出。
 */
export async function claimKdsKitchenRoleTransaction(
  db: Firestore,
  deviceId: string,
  _force: boolean
) {
  const docId = getPresenceDocId(deviceId);
  const kdsSessionRef = db.collection('kds_presence').doc(docId);
  const now = Date.now();
  const nextSession = {
    activeKitchenDeviceId: deviceId,
    lastHeartbeat: new Date(now).toISOString(),
    claimedAt: new Date(now).toISOString(),
    leaseExpiresAt: now + LEASE_DURATION_MS,
  };

  await kdsSessionRef.set(nextSession, { merge: true });
  return nextSession;
}

export async function heartbeatKdsKitchenRoleTransaction(db: Firestore, deviceId: string) {
  const docId = getPresenceDocId(deviceId);
  const kdsSessionRef = db.collection('kds_presence').doc(docId);
  const now = Date.now();
  const sessionData = {
    activeKitchenDeviceId: deviceId,
    lastHeartbeat: new Date(now).toISOString(),
    leaseExpiresAt: now + LEASE_DURATION_MS,
  };

  await kdsSessionRef.set(sessionData, { merge: true });
  return sessionData;
}

export async function releaseKdsKitchenRoleTransaction(db: Firestore, deviceId: string) {
  const docId = getPresenceDocId(deviceId);
  const kdsSessionRef = db.collection('kds_presence').doc(docId);
  await kdsSessionRef.set(
    {
      activeKitchenDeviceId: null,
      leaseExpiresAt: null,
    },
    { merge: true }
  );
}
