import { Order, OrderStatus } from '../../types';

export interface RecentOrderTransition {
  status?: OrderStatus;
  kdsStatus?: Order['kdsStatus'];
  kdsCompleted?: boolean;
  kdsCompletedAt?: string | null;
  completedAt?: string | null;
  paymentStatus?: Order['paymentStatus'];
  paidAt?: string | null;
  items?: any[];
  tableNumber?: string;
  quickNotes?: string;
  isFlagged?: boolean;
  flagReason?: string;
  isPaid?: boolean;
  timestamp: number;
}

const MUTATION_LOCK_TTL_MS = 10_000;
const TRANSITION_TTL_MS = 30_000;

/**
 * Pure reconciler preventing stale Firestore onSnapshot payloads from rolling back
 * optimistic KDS/cashier state transitions while mutations are in-flight or settling.
 */
export function reconcileIncomingOrders(
  incomingOrders: Order[],
  recentTransitions: Map<string, RecentOrderTransition>,
  deletedIds: { has(id: string): boolean },
  pendingMutations?: Map<string, number>,
  nowMs: number = Date.now()
): Order[] {
  if (!Array.isArray(incomingOrders)) return [];

  for (const [tId, tRecord] of recentTransitions.entries()) {
    if (nowMs - tRecord.timestamp > TRANSITION_TTL_MS) {
      recentTransitions.delete(tId);
    }
  }
  if (pendingMutations) {
    for (const [mId, lockTs] of pendingMutations.entries()) {
      if (nowMs - lockTs > MUTATION_LOCK_TTL_MS) {
        pendingMutations.delete(mId);
      }
    }
  }

  return incomingOrders
    .filter((ord) => !deletedIds.has(ord.id))
    .map((ord: Order) => {
      const transition = recentTransitions.get(ord.id);
      if (!transition) return ord;

      const isLocked = Boolean(
        pendingMutations &&
        pendingMutations.has(ord.id) &&
        nowMs - (pendingMutations.get(ord.id) || 0) <= MUTATION_LOCK_TTL_MS
      );

      let reconciled: Order = { ...ord };

      if (transition.status) {
        const statusConverged = ord.status === transition.status;
        const kdsConverged =
          transition.kdsCompleted === undefined || ord.kdsCompleted === transition.kdsCompleted;
        const paidConverged =
          transition.isPaid === undefined || ord.isPaid === transition.isPaid;

        if (!isLocked && statusConverged && kdsConverged && paidConverged) {
          recentTransitions.delete(ord.id);
        } else {
          reconciled.status = transition.status;
        }
      }

      if (transition.kdsStatus !== undefined) reconciled.kdsStatus = transition.kdsStatus;
      if (transition.kdsCompleted !== undefined) reconciled.kdsCompleted = transition.kdsCompleted;
      if (transition.kdsCompletedAt !== undefined) reconciled.kdsCompletedAt = transition.kdsCompletedAt;
      if (transition.completedAt !== undefined) reconciled.completedAt = transition.completedAt;
      if (transition.isPaid !== undefined) reconciled.isPaid = transition.isPaid;
      if (transition.paymentStatus !== undefined) reconciled.paymentStatus = transition.paymentStatus;
      if (transition.paidAt !== undefined) reconciled.paidAt = transition.paidAt;

      if (transition.tableNumber !== undefined && ord.tableNumber !== transition.tableNumber) {
        reconciled.tableNumber = transition.tableNumber;
      }

      if (transition.quickNotes !== undefined && ord.quickNotes !== transition.quickNotes) {
        reconciled.quickNotes = transition.quickNotes;
      }

      if (transition.isFlagged !== undefined) {
        reconciled.isFlagged = transition.isFlagged;
        if (transition.flagReason !== undefined) reconciled.flagReason = transition.flagReason;
      }

      if (transition.items && Array.isArray(transition.items)) {
        const itemMap = new Map((transition.items as any[]).map((it: any) => [it.id, it]));
        reconciled.items = ord.items.map(it => {
          const transIt: any = itemMap.get(it.id);
          if (transIt) {
            return {
              ...it,
              isCompleted: transIt.isCompleted !== undefined ? transIt.isCompleted : it.isCompleted,
              isPrepared: transIt.isPrepared !== undefined ? transIt.isPrepared : it.isPrepared,
            };
          }
          return it;
        });
      }

      return reconciled;
    });
}

// Bounded FIFO Set for memory leak prevention (max 1000 items)
export class BoundedSet<T> {
  private set = new Set<T>();
  private queue: T[] = [];

  constructor(private maxSize: number) {}

  add(value: T) {
    if (!this.set.has(value)) {
      if (this.queue.length >= this.maxSize) {
        const oldest = this.queue.shift();
        if (oldest !== undefined) {
          this.set.delete(oldest);
        }
      }
      this.set.add(value);
      this.queue.push(value);
    }
    return this;
  }

  has(value: T): boolean {
    return this.set.has(value);
  }
}
