import React from 'react';
import { TableConfig } from '../../../types';

export type TableStatusValue = TableConfig['status'] | undefined;

export function getTableStatusInlineText(status: TableStatusValue): string {
  switch (status) {
    case 'preserved':
      return '🟣 預約預訂';
    case 'in_use':
      return '🔵 已入座用餐';
    case 'pending_checkout':
      return '🟡 已出單待結';
    case 'cleaning':
      return '🔴 收拾清潔中';
    default:
      return '🟢 乾淨空桌';
  }
}

export function getFloorMapTableVisuals(status: TableStatusValue): {
  statusColorClass: string;
  iconLabel: string;
} {
  if (status === 'in_use') {
    return {
      statusColorClass: 'border-sky-500 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20',
      iconLabel: '🔵 已入座',
    };
  }
  if (status === 'pending_checkout') {
    return {
      statusColorClass: 'border-amber-500 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 animate-pulse',
      iconLabel: '🟡 待結帳',
    };
  }
  if (status === 'cleaning') {
    return {
      statusColorClass: 'border-rose-500 bg-rose-500/15 text-rose-450 hover:bg-rose-500/25',
      iconLabel: '🔴 清潔中',
    };
  }
  if (status === 'preserved') {
    return {
      statusColorClass: 'border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-400 hover:bg-fuchsia-500/25',
      iconLabel: '🟣 預約預訂',
    };
  }
  return {
    statusColorClass: 'border-emerald-500 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20',
    iconLabel: '🟢 空桌',
  };
}

export interface TableStatusBadgeProps {
  status: TableStatusValue;
  variant?: 'pill' | 'inline';
}

export const TableStatusBadge: React.FC<TableStatusBadgeProps> = ({
  status,
  variant = 'pill',
}) => {
  if (variant === 'inline') {
    return (
      <span className="text-[10px] text-zinc-400 font-mono">
        狀態: {getTableStatusInlineText(status)}
      </span>
    );
  }

  if (status === 'in_use') {
    return (
      <span className="bg-sky-500/10 text-sky-400 border border-sky-500/20 font-sans text-[8px] font-extrabold px-1.5 py-0.5 rounded">
        已入座
      </span>
    );
  }
  if (status === 'pending_checkout') {
    return (
      <span className="bg-amber-500/10 text-amber-500 border border-amber-500/20 font-sans text-[8px] font-extrabold px-1.5 py-0.5 rounded animate-pulse">
        待結帳
      </span>
    );
  }
  if (status === 'cleaning') {
    return (
      <span className="bg-rose-500/10 text-rose-450 border border-rose-500/20 font-sans text-[8px] font-extrabold px-1.5 py-0.5 rounded">
        清潔中
      </span>
    );
  }
  if (status === 'preserved') {
    return (
      <span className="bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20 font-sans text-[8px] font-extrabold px-1.5 py-0.5 rounded">
        預訂保留
      </span>
    );
  }
  return (
    <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-550/20 font-sans text-[8px] font-extrabold px-1.5 py-0.5 rounded">
      空閒中
    </span>
  );
};
