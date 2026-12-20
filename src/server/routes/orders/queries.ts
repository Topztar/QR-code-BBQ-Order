import express from 'express';
import type { OrderRouteContext } from '../orders';

export function registerOrderQueriesRoutes(app: express.Express, ctx: OrderRouteContext) {
  const { getLiveOrders, historyRateLimiter } = ctx;
  const noopMiddleware: express.RequestHandler = (_req, _res, next) => next();
  const historyLimiter = historyRateLimiter || noopMiddleware;

  // 1. History Check
  app.get('/api/orders/history-check', historyLimiter, (req, res) => {
    try {
      const { tableNumber, memberName } = req.query;
      const tableStr = tableNumber ? String(tableNumber).trim() : '';
      const memberStr = memberName ? String(memberName).trim() : '';
      const liveOrders = getLiveOrders();

      const hasUnpaidBillOnTable = tableStr
        ? Array.isArray(liveOrders) && liveOrders.some(o => o && o.tableNumber === tableStr && !o.isPaid)
        : false;

      const hasPastOrders = memberStr
        ? (Array.isArray(liveOrders) && liveOrders.some(o => o && o.customerName === memberStr)) ||
          memberStr === '沙貝泰烤老饕' ||
          memberStr === 'VIP Member'
        : false;

      res.json({
        hasUnpaidBillOnTable,
        hasPastOrders,
      });
    } catch (error) {
      console.error('[Sabay Server] Error in /api/orders/history-check:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        hasUnpaidBillOnTable: false,
        hasPastOrders: false,
      });
    }
  });

  // 2. Get All Orders
  app.get('/api/orders', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    const includeDeleted = req.query?.includeDeleted === 'true';
    const liveOrders = getLiveOrders();
    res.json(includeDeleted ? liveOrders : liveOrders.filter((o: any) => !o?.isDeleted));
  });

  // 2.5 Export Historical Completed Orders (Local Dev Parity with Cloud Functions)
  app.get('/api/orders/export', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 90);
    const thresholdIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const exported = getLiveOrders()
      .filter(
        (o) =>
          o &&
          !o.isDeleted &&
          (o.status === 'completed' || o.status === 'paid') &&
          (o.createdAt || '') >= thresholdIso
      )
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    res.json({ orders: exported, count: exported.length, days });
  });
}
