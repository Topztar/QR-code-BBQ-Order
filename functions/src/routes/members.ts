import express from 'express';
import { calculateEarnedPoints, POINTS_CONFIG } from '@sabay/shared';
import { createGetCachedSettings } from '../helpers';

export function registerMembersRoutes(app: express.Application, ctx: any) {
  const { db, requireStaffAuth, sendErrorResponse } = ctx;
  const membersRef = db.collection('members');
  const getCachedSettings = createGetCachedSettings(db);

  // 雙路徑路由包裝器
  const get = (routePath: string, ...handlers: express.RequestHandler[]) => app.get([`/api${routePath}`, routePath], ...handlers);
  const post = (routePath: string, ...handlers: express.RequestHandler[]) => app.post([`/api${routePath}`, routePath], ...handlers);

  // GET /members — list all members (staff-only view)
  get('/members', requireStaffAuth, async (_req: express.Request, res: express.Response) => {
    try {
      const snap = await membersRef.limit(500).get();
      const members = snap.docs.map((doc: any) => ({ ...doc.data() }));
      res.json(members);
    } catch (err) {
      sendErrorResponse(res, err, '取得會員列表失敗');
    }
  });

  // GET /members/:email — fetch a single member by email
  get('/members/:email', requireStaffAuth, async (req: express.Request, res: express.Response) => {
    try {
      const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
      const doc = await membersRef.doc(email).get();
      if (!doc.exists) {
        return res.status(404).json({ error: '會員不存在' });
      }
      res.json(doc.data());
    } catch (err) {
      sendErrorResponse(res, err, '取得會員失敗');
    }
  });

  // POST /members/:email/topup — add stored-value balance (staff cashier top-up)
  post('/members/:email/topup', requireStaffAuth, async (req: express.Request, res: express.Response) => {
    try {
      const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
      const { amount } = req.body;
      const amtNum = parseInt(amount, 10);

      if (isNaN(amtNum) || amtNum <= 0) {
        return res.status(400).json({ error: '儲值金額必須為大於零的有效整數' });
      }

      const docRef = membersRef.doc(email);

      const updatedMember = await db.runTransaction(async (t: any) => {
        const doc = await t.get(docRef);
        if (!doc.exists) {
          throw new Error('會員不存在，無法儲值');
        }
        const existingData = doc.data() || {};
        const currentBalance = existingData.balance || 0;
        const newBalance = currentBalance + amtNum;
        const updatedAt = Date.now();
        t.update(docRef, {
          balance: newBalance,
          updatedAt
        });
        return { ...existingData, balance: newBalance, updatedAt };
      });

      res.json({ success: true, member: updatedMember });
    } catch (err) {
      sendErrorResponse(res, err, '會員儲值失敗');
    }
  });

  // POST /members/:email/deduct — deduct balance at checkout (server-side validation)
  post('/members/:email/deduct', requireStaffAuth, async (req: express.Request, res: express.Response) => {
    try {
      const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
      const { amount, orderId } = req.body;
      const amtNum = parseInt(amount, 10);

      if (isNaN(amtNum) || amtNum <= 0) {
        return res.status(400).json({ error: '扣款金額必須為大於零的有效整數' });
      }

      const docRef = membersRef.doc(email);
      const settings = await getCachedSettings().catch(() => ({} as any));
      const ratio = Number(settings?.liveMemberPointsRatio) || POINTS_CONFIG.EARN_RATIO;
      const earnedPoints = calculateEarnedPoints(amtNum, ratio);


      const updatedMember = await db.runTransaction(async (t: any) => {
        const doc = await t.get(docRef);
        if (!doc.exists) {
          throw new Error('會員不存在，無法扣款');
        }
        const existingData = doc.data() || {};
        const currentBalance = existingData.balance || 0;
        if (currentBalance < amtNum) {
          throw new Error('會員儲值金餘額不足');
        }

        const newBalance = currentBalance - amtNum;
        const newPoints = (existingData.points || 0) + earnedPoints;
        const updatedAt = Date.now();
        t.update(docRef, {
          balance: newBalance,
          points: newPoints,
          updatedAt
        });
        return { ...existingData, balance: newBalance, points: newPoints, updatedAt };
      });

      res.json({ success: true, member: updatedMember, earnedPoints });
    } catch (err: any) {
      if (err.message && (err.message.includes('餘額不足') || err.message.includes('不存在'))) {
        return res.status(400).json({ error: err.message });
      }
      sendErrorResponse(res, err, '會員扣款失敗');
    }
  });
}
