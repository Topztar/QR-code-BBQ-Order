import express from 'express';
import {
  checkItemCompleteConcurrency,
  computeOrderStatusUpdates,
  computeOrderItemCompletionUpdates,
  evaluateKdsLease,
  KDS_LEASE_DURATION_MS,
  type KdsSession,
} from '@sabay/shared';
import type { OrderRouteContext } from '../orders';

const LEASE_DURATION_MS = KDS_LEASE_DURATION_MS;

export function registerOrderKdsRoutes(app: express.Express, ctx: OrderRouteContext) {
  const { getLiveOrders, saveStateToDisk } = ctx;

  // 13. Kitchen Complete
  app.put('/api/orders/:id/complete', (req, res) => {
    const { id } = req.params;
    const liveOrders = getLiveOrders();
    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.status === 'cancelled') {
      return res.status(409).json({ error: `訂單已取消 (${order.status})，不可變更為 completed` });
    }

    const nowIso = new Date().toISOString();
    Object.assign(order, computeOrderStatusUpdates(order, 'completed', nowIso));
    saveStateToDisk();
    res.json(order);
  });

  // 14. Toggle single order item completed state
  app.put('/api/orders/:id/items/:itemId/complete', (req, res) => {
    const { id, itemId } = req.params;
    const { isCompleted, isPrepared, expectedVersion, modifier } = req.body;

    const liveOrders = getLiveOrders();
    const order = liveOrders.find(o => o.id === id || o.orderNumber === id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const currentVersion = order.version || 0;
    const conflictCheck = checkItemCompleteConcurrency(
      expectedVersion,
      currentVersion,
      order.lastUpdatedBy?.role,
      modifier?.role
    );
    if (conflictCheck.hasConflict) {
      return res.status(409).json({
        error: conflictCheck.errorMessage,
        currentOrder: order,
      });
    }

    const nowIso = new Date().toISOString();
    const completion = computeOrderItemCompletionUpdates(
      order,
      itemId,
      isCompleted,
      isPrepared,
      nowIso,
      modifier
    );
    if (!completion) {
      return res.status(404).json({ error: 'Item not found' });
    }

    Object.assign(order, completion.updates);
    saveStateToDisk();
    res.json(order);
  });

  // --- KDS Mutex Lock Session in Local Mode (via @sabay/shared evaluateKdsLease) ---
  let localKdsSession: KdsSession = {
    activeKitchenDeviceId: null,
    lastHeartbeat: null,
    claimedAt: null,
    leaseExpiresAt: null,
  };

  app.post('/api/kds/claim-kitchen', (req, res) => {
    const { deviceId, force } = req.body;
    if (!deviceId) return res.status(400).json({ error: 'deviceId is required' });

    const evalResult = evaluateKdsLease(localKdsSession, deviceId, Date.now(), Boolean(force), LEASE_DURATION_MS);
    if (!evalResult.allowed) {
      return res.status(409).json({
        error: '目前已有其他平板登入為【廚房】角色',
        activeKitchenDeviceId: evalResult.activeKitchenDeviceId,
        lastHeartbeat: evalResult.lastHeartbeat,
      });
    }

    localKdsSession = evalResult.nextSession;
    res.json({ success: true, session: localKdsSession });
  });

  app.post('/api/kds/heartbeat', (req, res) => {
    const { deviceId } = req.body;
    if (!deviceId) return res.status(400).json({ error: 'deviceId is required' });

    if (localKdsSession.activeKitchenDeviceId !== deviceId) {
      return res.status(403).json({ error: '您的廚房角色已被其他裝置取代', code: 'PREEMPTED' });
    }

    const evalResult = evaluateKdsLease(localKdsSession, deviceId, Date.now(), false, LEASE_DURATION_MS);
    localKdsSession = evalResult.nextSession;

    res.json({ success: true, session: localKdsSession });
  });

  app.post('/api/kds/release-kitchen', (req, res) => {
    const { deviceId } = req.body;
    if (!deviceId) return res.status(400).json({ error: 'deviceId is required' });

    if (localKdsSession.activeKitchenDeviceId === deviceId) {
      localKdsSession = {
        ...localKdsSession,
        activeKitchenDeviceId: null,
        leaseExpiresAt: null,
      };
    }

    res.json({ success: true, message: '廚房角色已成功釋放' });
  });
}
