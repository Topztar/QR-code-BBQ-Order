import React from 'react';

export interface OrderRefundAuditRailProps {
  refundLogs?: any[];
}

export const OrderRefundAuditRail: React.FC<OrderRefundAuditRailProps> = ({ refundLogs }) => {
  if (!refundLogs || refundLogs.length === 0) return null;

  return (
    <div className="mt-4 pt-3 border-t border-orange-500/20 bg-orange-500/5 p-3 rounded-lg space-y-2">
      <span className="text-[10px] text-orange-400 font-extrabold block uppercase tracking-wider">
        📔 已簽核已結帳退貨與追加款稽核明細 ({refundLogs.length} 筆)
      </span>
      <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
        {refundLogs.map((log: any) => (
          <div
            key={log.id}
            className="text-[10.5px] border-b border-orange-500/10 pb-2 last:border-0 last:pb-0 font-sans"
          >
            <div className="flex justify-between font-bold text-white">
              <span>{log.type === 'refund' ? '🏮 已核准退貨核銷' : '📈 已簽核追加補款'}</span>
              <span className={log.totalDiff < 0 ? 'text-rose-400 font-mono' : 'text-emerald-400 font-mono'}>
                {log.totalDiff < 0 ? `退核 NT$ ${Math.abs(log.totalDiff)}` : `補收 NT$ ${log.totalDiff}`}
              </span>
            </div>
            <p className="text-zinc-300 mt-0.5">
              標的物: {log.itemName} (增減量: {log.qtyChange > 0 ? `+${log.qtyChange}` : log.qtyChange})
            </p>
            <div className="flex justify-between text-zinc-400 text-[9.5px] mt-1 italic font-mono">
              <span>
                原因: {log.reason} {log.notes && `(${log.notes})`}
              </span>
              <span>經辦: {log.authorizedByPin}</span>
            </div>
            <span className="block text-zinc-500 text-[8.5px] text-right mt-0.5">
              {new Date(log.timestamp).toLocaleString()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
