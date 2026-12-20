import express from 'express';
import { calculateEarnedPoints, POINTS_CONFIG } from '@sabay/shared';
import { sanitizeString } from '../../../functions/src/validators';
import { isLocalStaffRequest } from './staff';

export interface MemberRouteContext {
  getLiveMembers: () => any[];
  setLiveMembers: (members: any[]) => void;
  getLiveMemberPointsRatio: () => number;
  saveStateToDisk: () => void;
}

export function registerMembersRoutes(app: express.Express, ctx: MemberRouteContext) {
  const {
    getLiveMembers,
    getLiveMemberPointsRatio,
    saveStateToDisk
  } = ctx;

  // GET /api/members — list all members (staff-only view)
  app.get('/api/members', (_req, res) => {
    res.json(getLiveMembers());
  });

  // POST /api/members — create-if-absent member record (never overwrites existing balance/points)
  app.post('/api/members', (req, res) => {
    const authHeader = req?.headers?.authorization;
    if (authHeader && !isLocalStaffRequest(req)) {
      return res.status(401).json({ error: '未授權存取：安全憑證無效或已過期' });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: '無效的會員資料格式' });
    }

    const email = sanitizeString(body.email, 160).toLowerCase();
    if (!email || !email.includes('@') || email.startsWith('@') || email.endsWith('@')) {
      return res.status(400).json({ error: '請輸入有效的電子郵箱格式' });
    }
    const name = sanitizeString(body.name, 80);
    if (!name) {
      return res.status(400).json({ error: '請輸入有效的會員姓名' });
    }
    const avatar = body.avatar !== undefined && body.avatar !== null ? sanitizeString(body.avatar, 512) : undefined;

    const rawBalance = body.balance !== undefined && body.balance !== '' ? Number(body.balance) : 0;
    const rawPoints = body.points !== undefined && body.points !== '' ? Number(body.points) : 0;
    if (!Number.isFinite(rawBalance) || rawBalance < 0) {
      return res.status(400).json({ error: '會員儲值金餘額必須為大於或等於零的有效數值' });
    }
    if (!Number.isFinite(rawPoints) || rawPoints < 0) {
      return res.status(400).json({ error: '會員點數必須為大於或等於零的有效數值' });
    }

    const liveMembers = getLiveMembers();
    const existing = liveMembers.find(m => m.email && m.email.toLowerCase() === email);
    if (existing) {
      return res.status(200).json({ success: true, created: false, member: existing });
    }

    const now = Date.now();
    const newMember = {
      id: Buffer.from(email, 'utf8').toString('base64'),
      email,
      name,
      ...(avatar ? { avatar } : {}),
      balance: Math.floor(rawBalance),
      points: Math.floor(rawPoints),
      createdAt: now,
      updatedAt: now,
    };
    liveMembers.push(newMember);
    saveStateToDisk();
    return res.status(201).json({ success: true, created: true, member: newMember });
  });

  // GET /api/members/:email — fetch a single member by email
  app.get('/api/members/:email', (req, res) => {
    const email = decodeURIComponent(req.params.email).trim().toLowerCase();
    const liveMembers = getLiveMembers();
    const member = liveMembers.find(m => m.email.toLowerCase() === email);
    if (!member) return res.status(404).json({ error: '會員帳號不存在 / Member not found' });
    res.json(member);
  });

  // POST /api/members/:email/topup — add stored-value balance (staff cashier top-up)
  app.post('/api/members/:email/topup', (req, res) => {
    const email = decodeURIComponent(req.params.email).trim().toLowerCase();
    const { amount } = req.body;
    const amtNum = Number(amount);
    if (!amount || isNaN(amtNum) || amtNum <= 0) {
      return res.status(400).json({ error: '儲值金額必須為正整數 / Amount must be a positive number' });
    }
    const liveMembers = getLiveMembers();
    const memberIdx = liveMembers.findIndex(m => m.email.toLowerCase() === email);
    if (memberIdx < 0) return res.status(404).json({ error: '會員帳號不存在 / Member not found' });
    liveMembers[memberIdx].balance = (liveMembers[memberIdx].balance || 0) + amtNum;
    liveMembers[memberIdx].updatedAt = Date.now();
    saveStateToDisk();
    console.log(`[Members] Top-up NT$${amtNum} for ${email}. New balance: NT$${liveMembers[memberIdx].balance}`);
    return res.json({ success: true, member: liveMembers[memberIdx] });
  });

  // POST /api/members/:email/deduct — deduct balance at checkout (server-side validation)
  app.post('/api/members/:email/deduct', (req, res) => {
    const email = decodeURIComponent(req.params.email).trim().toLowerCase();
    const { amount, orderId } = req.body;
    const amtNum = Number(amount);
    if (!amount || isNaN(amtNum) || amtNum <= 0) {
      return res.status(400).json({ error: '扣款金額必須為正整數 / Amount must be a positive number' });
    }
    const liveMembers = getLiveMembers();
    const memberIdx = liveMembers.findIndex(m => m.email.toLowerCase() === email);
    if (memberIdx < 0) return res.status(404).json({ error: '會員帳號不存在 / Member not found' });
    const currentBalance = liveMembers[memberIdx].balance || 0;
    if (currentBalance < amtNum) {
      return res.status(400).json({
        error: `儲值餘額不足！目前餘額 NT$${currentBalance}，需扣 NT$${amtNum}`,
        currentBalance,
        required: amtNum
      });
    }
    liveMembers[memberIdx].balance = currentBalance - amtNum;
    // Award loyalty points: ratio = NT$liveMemberPointsRatio per 1 point
    const ratio = getLiveMemberPointsRatio() || POINTS_CONFIG.EARN_RATIO;
    const earnedPoints = calculateEarnedPoints(amtNum, ratio);
    liveMembers[memberIdx].points = (liveMembers[memberIdx].points || 0) + earnedPoints;
    liveMembers[memberIdx].updatedAt = Date.now();
    saveStateToDisk();
    console.log(`[Members] Deducted NT$${amtNum} (order: ${orderId || 'N/A'}) for ${email}. ` +
      `Remaining: NT$${liveMembers[memberIdx].balance}. Points earned: +${earnedPoints}`);
    return res.json({ success: true, member: liveMembers[memberIdx], earnedPoints });
  });
}
