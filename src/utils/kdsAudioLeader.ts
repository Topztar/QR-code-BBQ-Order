/**
 * 👑 KDS Cross-Tab Audio Leader Election Engine (BroadcastChannel)
 *
 * Provides:
 * 1. Single Leader Tab Voice Announcement (單一領袖分頁播報) across multiple KDS tabs on the same device.
 * 2. Automatic leader election, heartbeat watchdog, and seamless failover when tabs close.
 * 3. Prevents overlapping/echoing speech synthesis & chime audio when multi-windows are open.
 * 4. Deterministic tie-breaking, epoch-guarded preemptive claim, and active/standby lifecycle.
 */

import { safeStorage } from '../lib/safeStorage';

export interface BroadcastChannelLike {
  name: string;
  postMessage(message: any): void;
  addEventListener(type: 'message', listener: (event: { data: any }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: any }) => void): void;
  close(): void;
}

export type LeaderMessage =
  | { type: 'WHO_IS_LEADER'; senderId: string; createdAt: number; epoch?: number }
  | { type: 'HEARTBEAT'; leaderId: string; timestamp: number; createdAt: number; epoch?: number }
  | { type: 'CLAIM_LEADERSHIP'; candidateId: string; createdAt: number; force?: boolean; epoch?: number }
  | { type: 'RESIGN_LEADERSHIP'; leaderId: string; epoch?: number };

export interface KdsAudioLeaderOptions {
  channelName?: string;
  tabId?: string;
  heartbeatInterval?: number;
  heartbeatTimeout?: number;
  queryTimeout?: number;
  claimTimeout?: number;
  channelFactory?: (name: string) => BroadcastChannelLike;
  /** Start in passive standby mode (no election/heartbeats until a subscriber joins). */
  startInStandby?: boolean;
}

export class KdsAudioLeaderElection {
  private tabId: string;
  private createdAt: number;
  private channelName: string;
  private heartbeatInterval: number;
  private heartbeatTimeout: number;
  private queryTimeout: number;
  private claimTimeout: number;

  private isLeaderState: boolean = false;
  private leaderId: string | null = null;
  private isStandby: boolean = false;
  private hasChannelSupport: boolean = true;
  private epoch: number = 0;
  private channel: BroadcastChannelLike | null = null;

  private heartbeatTimer: any = null;
  private watchdogTimer: any = null;
  private queryTimer: any = null;
  private electionTimer: any = null;
  private passiveLeaderTimer: any = null;

  private subscribers: Set<(isLeader: boolean) => void> = new Set();
  private boundHandleMessage: (event: { data: any }) => void;
  private boundHandleUnload: () => void;
  private isDestroyed: boolean = false;

  constructor(options: KdsAudioLeaderOptions = {}) {
    this.tabId = options.tabId || `kds_tab_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    this.createdAt = Date.now();
    this.channelName = options.channelName || 'sabay_kds_audio_leader';
    this.heartbeatInterval = options.heartbeatInterval ?? 1500;
    this.heartbeatTimeout = options.heartbeatTimeout ?? 3500;
    this.queryTimeout = options.queryTimeout ?? 300;
    this.claimTimeout = options.claimTimeout ?? 100;
    this.isStandby = Boolean(options.startInStandby);

    this.boundHandleMessage = this.handleMessage.bind(this);
    this.boundHandleUnload = this.handleUnload.bind(this);

    this.initChannel(options.channelFactory);
  }

  private initChannel(channelFactory?: (name: string) => BroadcastChannelLike) {
    if (!channelFactory && (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined')) {
      // Non-browser / unsupported BroadcastChannel environment: single-tab leader without idle timers
      this.hasChannelSupport = false;
      if (!this.isStandby) {
        this.isLeaderState = true;
        this.leaderId = this.tabId;
      }
      return;
    }

    try {
      if (channelFactory) {
        this.channel = channelFactory(this.channelName);
      } else if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(this.channelName);
      }

      if (this.channel) {
        this.channel.addEventListener('message', this.boundHandleMessage);
      }

      if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', this.boundHandleUnload);
      }

      // 1. Always query if an active leader is already running (allows standby observers like Cashier to detect KDS)
      this.postMessage({
        type: 'WHO_IS_LEADER',
        senderId: this.tabId,
        createdAt: this.createdAt,
        epoch: this.epoch,
      });

      // 2. Only active participants run queryTimeout -> election
      if (!this.isStandby) {
        this.startQueryTimer();
      }
    } catch (err) {
      console.warn('[KDS Audio Leader] BroadcastChannel init error, falling back to local leader:', err);
      this.hasChannelSupport = false;
      if (!this.isStandby) {
        this.isLeaderState = true;
        this.leaderId = this.tabId;
      }
    }
  }

  private startQueryTimer() {
    this.cancelQueryTimer();
    this.queryTimer = setTimeout(() => {
      if (this.isDestroyed || this.isStandby || this.leaderId) return;
      this.startElection(0);
    }, this.queryTimeout);
  }

  private resumeParticipation() {
    if (this.isDestroyed || !this.isStandby) return;
    this.isStandby = false;
    this.clearPassiveLeaderTimer();

    if (!this.hasChannelSupport) {
      const wasLeader = this.isLeaderState;
      this.isLeaderState = true;
      this.leaderId = this.tabId;
      if (!wasLeader) {
        this.notifySubscribers();
      }
      return;
    }

    if (this.leaderId && this.leaderId !== this.tabId) {
      // A known remote leader is active; monitor it with watchdog
      this.resetWatchdog();
      return;
    }

    // No known leader: query and start election if nobody replies
    this.postMessage({
      type: 'WHO_IS_LEADER',
      senderId: this.tabId,
      createdAt: this.createdAt,
      epoch: this.epoch,
    });
    this.startQueryTimer();
  }

  private postMessage(msg: LeaderMessage) {
    if (!this.channel || this.isDestroyed) return;
    try {
      this.channel.postMessage(msg);
    } catch (err) {
      console.warn('[KDS Audio Leader] postMessage failed:', err);
    }
  }

  private handleMessage(event: { data: any }) {
    if (this.isDestroyed || !event || !event.data) return;
    const msg = event.data as LeaderMessage;

    switch (msg.type) {
      case 'WHO_IS_LEADER': {
        if (this.isLeaderState && !this.isStandby) {
          // Respond to the newcomer that this tab is active leader
          this.postMessage({
            type: 'HEARTBEAT',
            leaderId: this.tabId,
            timestamp: Date.now(),
            createdAt: this.createdAt,
            epoch: this.epoch,
          });
        }
        break;
      }

      case 'HEARTBEAT': {
        if (msg.leaderId === this.tabId) {
          // Ignore own reflection
          return;
        }

        const msgEpoch = msg.epoch ?? 0;

        // Ignore stale in-flight heartbeat from an older epoch
        if (msgEpoch < this.epoch) {
          if (this.isLeaderState && !this.isStandby) {
            this.postMessage({
              type: 'HEARTBEAT',
              leaderId: this.tabId,
              timestamp: Date.now(),
              createdAt: this.createdAt,
              epoch: this.epoch,
            });
          }
          return;
        }

        if (this.isStandby) {
          // Passive observer tracks remote leader without starting election
          this.epoch = Math.max(this.epoch, msgEpoch);
          this.leaderId = msg.leaderId;
          this.resetPassiveLeaderTimer();
          return;
        }

        if (msgEpoch > this.epoch) {
          this.epoch = msgEpoch;
          if (this.isLeaderState) {
            this.demoteToFollower(msg.leaderId);
          } else {
            this.cancelQueryTimer();
            this.cancelElectionTimer();
            this.leaderId = msg.leaderId;
            this.resetWatchdog();
          }
          return;
        }

        // Same epoch
        if (this.isLeaderState) {
          // Split-brain conflict resolution: earlier createdAt wins, then lexicographical ID
          const senderCreatedAt = msg.createdAt || 0;
          if (
            senderCreatedAt < this.createdAt ||
            (senderCreatedAt === this.createdAt && msg.leaderId < this.tabId)
          ) {
            // Other tab has seniority, demote self
            this.demoteToFollower(msg.leaderId);
          } else {
            // This tab has seniority, assert leadership
            this.postMessage({
              type: 'HEARTBEAT',
              leaderId: this.tabId,
              timestamp: Date.now(),
              createdAt: this.createdAt,
              epoch: this.epoch,
            });
          }
        } else {
          // Normal heartbeat from leader
          this.cancelQueryTimer();
          this.cancelElectionTimer();
          this.leaderId = msg.leaderId;
          this.resetWatchdog();
        }
        break;
      }

      case 'CLAIM_LEADERSHIP': {
        if (msg.candidateId === this.tabId) return;

        const msgEpoch = msg.epoch ?? 0;

        if (msg.force) {
          if (msgEpoch < this.epoch) {
            if (this.isLeaderState && !this.isStandby) {
              this.postMessage({
                type: 'HEARTBEAT',
                leaderId: this.tabId,
                timestamp: Date.now(),
                createdAt: this.createdAt,
                epoch: this.epoch,
              });
            }
            return;
          }

          this.epoch = Math.max(this.epoch, msgEpoch);

          if (this.isStandby) {
            this.leaderId = msg.candidateId;
            this.resetPassiveLeaderTimer();
            return;
          }

          // Preemptive claim: demote self immediately
          this.demoteToFollower(msg.candidateId);
          return;
        }

        if (this.isStandby) return;

        if (this.isLeaderState) {
          // Leader already exists; inform candidate
          this.postMessage({
            type: 'HEARTBEAT',
            leaderId: this.tabId,
            timestamp: Date.now(),
            createdAt: this.createdAt,
            epoch: this.epoch,
          });
        } else {
          if (msgEpoch < this.epoch) return;
          // Candidate claiming while this tab is a follower or candidate
          const senderCreatedAt = msg.createdAt || 0;
          if (
            msgEpoch > this.epoch ||
            senderCreatedAt < this.createdAt ||
            (senderCreatedAt === this.createdAt && msg.candidateId < this.tabId)
          ) {
            this.epoch = Math.max(this.epoch, msgEpoch);
            this.cancelElectionTimer();
            this.leaderId = msg.candidateId;
            this.resetWatchdog();
          }
        }
        break;
      }

      case 'RESIGN_LEADERSHIP': {
        if (msg.epoch !== undefined && msg.epoch > this.epoch) {
          this.epoch = msg.epoch;
        }
        if (msg.leaderId === this.leaderId) {
          this.leaderId = null;
          this.clearWatchdog();
          this.clearPassiveLeaderTimer();
          if (!this.isLeaderState && !this.isStandby) {
            // Instant failover with small random jitter
            const jitter = Math.floor(Math.random() * 80);
            this.startElection(jitter);
          }
        }
        break;
      }
    }
  }

  public startElection(delayMs: number = 0) {
    if (this.isDestroyed || this.isStandby || this.isLeaderState) return;
    this.cancelElectionTimer();

    this.electionTimer = setTimeout(() => {
      if (this.isDestroyed || this.isStandby || this.isLeaderState || this.leaderId) return;

      // Broadcast claim
      this.postMessage({
        type: 'CLAIM_LEADERSHIP',
        candidateId: this.tabId,
        createdAt: this.createdAt,
        epoch: this.epoch,
      });

      // Wait claimTimeout to ensure no senior claims arrived
      this.electionTimer = setTimeout(() => {
        if (this.isDestroyed || this.isStandby || this.leaderId) return;
        this.promoteToLeader();
      }, this.claimTimeout);
    }, delayMs);
  }

  public promoteToLeader() {
    if (this.isDestroyed) return;
    this.isStandby = false;
    this.cancelQueryTimer();
    this.cancelElectionTimer();
    this.clearWatchdog();
    this.clearPassiveLeaderTimer();

    const wasLeader = this.isLeaderState;
    this.isLeaderState = true;
    this.leaderId = this.tabId;

    if (this.hasChannelSupport && this.channel !== null) {
      // Send immediate heartbeat
      this.postMessage({
        type: 'HEARTBEAT',
        leaderId: this.tabId,
        timestamp: Date.now(),
        createdAt: this.createdAt,
        epoch: this.epoch,
      });

      // Start periodic heartbeats
      this.startHeartbeatInterval();
    }

    if (!wasLeader) {
      this.notifySubscribers();
    }
  }

  public demoteToFollower(newLeaderId?: string) {
    if (this.isDestroyed) return;
    this.stopHeartbeatInterval();
    this.cancelQueryTimer();
    this.cancelElectionTimer();
    this.clearPassiveLeaderTimer();

    const wasLeader = this.isLeaderState;
    this.isLeaderState = false;
    this.leaderId = newLeaderId ?? null;

    if (this.isStandby || !this.hasChannelSupport) {
      this.clearWatchdog();
    } else {
      this.resetWatchdog();
    }

    if (wasLeader) {
      this.notifySubscribers();
    }
  }

  public claimLeadership(force: boolean = true) {
    if (this.isDestroyed) return;
    this.isStandby = false;
    if (this.isLeaderState) return;

    if (force) {
      this.epoch += 1;
    }

    this.postMessage({
      type: 'CLAIM_LEADERSHIP',
      candidateId: this.tabId,
      createdAt: this.createdAt,
      force,
      epoch: this.epoch,
    });

    this.promoteToLeader();
  }

  public resignLeadership(options: { standby?: boolean } = { standby: true }) {
    if (this.isDestroyed) return;

    const enterStandby = options.standby !== false;
    if (enterStandby) {
      this.isStandby = true;
    }

    this.cancelQueryTimer();
    this.cancelElectionTimer();
    this.clearWatchdog();
    this.clearPassiveLeaderTimer();
    this.stopHeartbeatInterval();

    if (this.isLeaderState) {
      this.postMessage({
        type: 'RESIGN_LEADERSHIP',
        leaderId: this.tabId,
        epoch: this.epoch,
      });
    }

    this.demoteToFollower(undefined);
  }

  private startHeartbeatInterval() {
    this.stopHeartbeatInterval();
    this.heartbeatTimer = setInterval(() => {
      if (!this.isLeaderState || this.isStandby || this.isDestroyed) return;
      this.postMessage({
        type: 'HEARTBEAT',
        leaderId: this.tabId,
        timestamp: Date.now(),
        createdAt: this.createdAt,
        epoch: this.epoch,
      });
    }, this.heartbeatInterval);
  }

  private stopHeartbeatInterval() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private resetWatchdog() {
    this.clearWatchdog();
    if (this.isStandby || !this.hasChannelSupport) return;
    this.watchdogTimer = setTimeout(() => {
      if (this.isDestroyed || this.isStandby || this.isLeaderState) return;
      // Leader missed heartbeat -> trigger new election
      this.leaderId = null;
      const jitter = Math.floor(Math.random() * 120);
      this.startElection(jitter);
    }, this.heartbeatTimeout);
  }

  private clearWatchdog() {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private resetPassiveLeaderTimer() {
    this.clearPassiveLeaderTimer();
    this.passiveLeaderTimer = setTimeout(() => {
      if (this.isDestroyed || !this.isStandby) return;
      this.leaderId = null;
    }, this.heartbeatTimeout);
  }

  private clearPassiveLeaderTimer() {
    if (this.passiveLeaderTimer) {
      clearTimeout(this.passiveLeaderTimer);
      this.passiveLeaderTimer = null;
    }
  }

  private cancelQueryTimer() {
    if (this.queryTimer) {
      clearTimeout(this.queryTimer);
      this.queryTimer = null;
    }
  }

  private cancelElectionTimer() {
    if (this.electionTimer) {
      clearTimeout(this.electionTimer);
      this.electionTimer = null;
    }
  }

  private handleUnload() {
    if (this.isLeaderState) {
      this.resignLeadership({ standby: true });
    }
  }

  private notifySubscribers() {
    for (const listener of this.subscribers) {
      try {
        listener(this.isLeaderState);
      } catch (err) {
        console.error('[KDS Audio Leader] listener error:', err);
      }
    }
  }

  public subscribe(listener: (isLeader: boolean) => void): () => void {
    const wasEmpty = this.subscribers.size === 0;
    this.subscribers.add(listener);

    if (wasEmpty && this.isStandby && !this.isDestroyed) {
      this.resumeParticipation();
    }

    return () => {
      if (!this.subscribers.delete(listener)) return;
      if (this.subscribers.size === 0 && !this.isDestroyed) {
        this.resignLeadership({ standby: true });
      }
    };
  }

  public isLeader(): boolean {
    return this.isLeaderState;
  }

  public getLeaderId(): string | null {
    return this.leaderId;
  }

  public getTabId(): string {
    return this.tabId;
  }

  public destroy() {
    this.isDestroyed = true;
    this.cancelQueryTimer();
    this.cancelElectionTimer();
    this.clearWatchdog();
    this.clearPassiveLeaderTimer();
    this.stopHeartbeatInterval();

    if (this.channel) {
      try {
        this.channel.removeEventListener('message', this.boundHandleMessage);
        this.channel.close();
      } catch (_) {}
      this.channel = null;
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.boundHandleUnload);
    }

    this.subscribers.clear();
  }
}

// Global Singleton for application runtime
let globalLeaderElectionInstance: KdsAudioLeaderElection | null = null;
const CASHIER_CHIME_DEDUP_KEY = 'sabay_cashier_chime_dedup';
const CASHIER_CHIME_DEDUP_WINDOW_MS = 2000;

export function getKdsAudioLeaderManager(): KdsAudioLeaderElection {
  if (!globalLeaderElectionInstance) {
    globalLeaderElectionInstance = new KdsAudioLeaderElection({ startInStandby: true });
  }
  return globalLeaderElectionInstance;
}

export function initPassiveAudioLeaderObserver(): void {
  getKdsAudioLeaderManager();
}

/**
 * Determine whether the Cashier tab should play the order chime.
 * Suppresses chime when a KDS Audio Leader is active on this machine, and deduplicates
 * simultaneous chimes across multiple Cashier tabs for the same order batch.
 */
export function shouldPlayCashierChime(orderIds?: string[]): boolean {
  const mgr = getKdsAudioLeaderManager();
  if (mgr.isLeader() || mgr.getLeaderId() !== null) {
    return false;
  }

  if (orderIds && orderIds.length > 0) {
    const key = [...orderIds].sort().join(',');
    const now = Date.now();
    try {
      const raw = safeStorage.getItem(CASHIER_CHIME_DEDUP_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { key?: string; ts?: number };
        if (parsed.key === key && typeof parsed.ts === 'number' && now - parsed.ts < CASHIER_CHIME_DEDUP_WINDOW_MS) {
          return false;
        }
      }
      safeStorage.setItem(CASHIER_CHIME_DEDUP_KEY, JSON.stringify({ key, ts: now }));
    } catch (_) {
      // If storage fails, fail open so single cashier tab still rings
    }
  }

  return true;
}

export function isAudioLeader(): boolean {
  return getKdsAudioLeaderManager().isLeader();
}

export function getAudioLeaderId(): string | null {
  return getKdsAudioLeaderManager().getLeaderId();
}

export function getAudioTabId(): string {
  return getKdsAudioLeaderManager().getTabId();
}

export function claimAudioLeadership(force: boolean = true): void {
  getKdsAudioLeaderManager().claimLeadership(force);
}

export function resignAudioLeadership(options?: { standby?: boolean }): void {
  getKdsAudioLeaderManager().resignLeadership(options);
}

export function subscribeAudioLeader(listener: (isLeader: boolean) => void): () => void {
  return getKdsAudioLeaderManager().subscribe(listener);
}

/** @internal Reset global singleton for isolated unit tests */
export function resetKdsAudioLeaderManagerForTests(): void {
  if (globalLeaderElectionInstance) {
    globalLeaderElectionInstance.destroy();
    globalLeaderElectionInstance = null;
  }
}
