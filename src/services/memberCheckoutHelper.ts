import { apiFetch } from '../lib/api';
import { memberService } from './memberService';

export interface MemberDeductResult {
  success: boolean;
  email?: string;
  amount?: number;
  member?: any;
  error?: string;
}

export interface MemberRollbackResult {
  success: boolean;
  member?: any;
  error?: string;
}

/**
 * Deducts the specified order amount from a member's server-authoritative balance
 * and synchronizes the updated balance/points to local `memberService`.
 */
export async function deductMemberBalanceForCheckout(
  email: string,
  amount: number,
  orderId?: string
): Promise<MemberDeductResult> {
  if (!email) {
    return {
      success: false,
      error: '找不到匹配此結帳單的會員帳戶，無法使用會員餘額付款！',
    };
  }

  try {
    const deductRes = await apiFetch(`/api/members/${encodeURIComponent(email)}/deduct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, orderId }),
    });

    const deductData = await deductRes.json();
    if (!deductRes.ok || !deductData.member) {
      return {
        success: false,
        error: `會員餘額扣抵失敗：${deductData.error || '餘額不足或系統異常'}！`,
      };
    }

    memberService.updateMember(email, {
      balance: deductData.member.balance,
      points: deductData.member.points,
    });

    return {
      success: true,
      email,
      amount,
      member: deductData.member,
    };
  } catch (err: any) {
    return {
      success: false,
      error: `連線伺服器失敗，無法完成會員餘額扣抵：${err?.message || err}`,
    };
  }
}

/**
 * Compensating transaction helper: refunds a previously deducted member amount
 * via `/api/members/:email/topup` if the subsequent checkout write fails.
 */
export async function rollbackMemberDeduction(
  email: string | null,
  amount: number
): Promise<MemberRollbackResult> {
  if (!email || amount <= 0) {
    return { success: false };
  }

  try {
    const rbRes = await apiFetch(`/api/members/${encodeURIComponent(email)}/topup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount }),
    });
    const rbData = await rbRes.json();
    if (rbRes.ok && rbData.member) {
      memberService.updateMember(email, {
        balance: rbData.member.balance,
        points: rbData.member.points,
      });
      return { success: true, member: rbData.member };
    }
    return { success: false, error: rbData?.error };
  } catch (rbErr: any) {
    console.error('[Critical] Member deduction rollback failed:', rbErr);
    return { success: false, error: rbErr?.message || String(rbErr) };
  }
}
