import { Firestore } from 'firebase-admin/firestore';
import { evaluateKdsLease, KDS_LEASE_DURATION_MS } from '@sabay/shared';

const LEASE_DURATION_MS = KDS_LEASE_DURATION_MS;

export async function claimKdsKitchenRoleTransaction(
  db: Firestore,
  deviceId: string,
  force: boolean
) {
  const kdsSessionRef = db.collection('kds_presence').doc('kitchen');
  return db.runTransaction(async (t) => {
    const snap = await t.get(kdsSessionRef);
    const data = snap.exists ? (snap.data() as any) : null;
    const evalResult = evaluateKdsLease(data, deviceId, Date.now(), force, LEASE_DURATION_MS);

    if (!evalResult.allowed) {
      const conflictErr: any = new Error('KITCHEN_ROLE_OCCUPIED');
      conflictErr.statusCode = 409;
      conflictErr.activeKitchenDeviceId = evalResult.activeKitchenDeviceId;
      conflictErr.lastHeartbeat = evalResult.lastHeartbeat;
      throw conflictErr;
    }

    t.set(kdsSessionRef, evalResult.nextSession, { merge: true });
    return evalResult.nextSession;
  });
}

export async function heartbeatKdsKitchenRoleTransaction(db: Firestore, deviceId: string) {
  const kdsSessionRef = db.collection('kds_presence').doc('kitchen');
  return db.runTransaction(async (t) => {
    const snap = await t.get(kdsSessionRef);
    const data = snap.exists ? (snap.data() as any) : null;

    if (!data || data.activeKitchenDeviceId !== deviceId) {
      const preemptedErr: any = new Error('KITCHEN_ROLE_PREEMPTED');
      preemptedErr.statusCode = 409;
      throw preemptedErr;
    }

    const evalResult = evaluateKdsLease(data, deviceId, Date.now(), false, LEASE_DURATION_MS);
    const sessionData = {
      ...data,
      lastHeartbeat: evalResult.nextSession.lastHeartbeat,
      leaseExpiresAt: evalResult.nextSession.leaseExpiresAt,
    };

    t.update(kdsSessionRef, {
      lastHeartbeat: evalResult.nextSession.lastHeartbeat,
      leaseExpiresAt: evalResult.nextSession.leaseExpiresAt,
    });

    return sessionData;
  });
}

export async function releaseKdsKitchenRoleTransaction(db: Firestore, deviceId: string) {
  const kdsSessionRef = db.collection('kds_presence').doc('kitchen');
  await db.runTransaction(async (t) => {
    const snap = await t.get(kdsSessionRef);
    if (!snap.exists) return;
    const data = snap.data() as any;

    if (data && data.activeKitchenDeviceId === deviceId) {
      t.update(kdsSessionRef, {
        activeKitchenDeviceId: null,
        leaseExpiresAt: null,
      });
    }
  });
}
