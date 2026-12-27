/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  KdsAudioLeaderElection,
  BroadcastChannelLike,
  shouldPlayCashierChime,
  getKdsAudioLeaderManager,
  resetKdsAudioLeaderManagerForTests,
} from '../kdsAudioLeader';
import { useKdsAudioLeader } from '../../hooks/useKdsAudioLeader';
import { safeStorage } from '../../lib/safeStorage';

class ControlledBroadcastChannel implements BroadcastChannelLike {
  public name: string;
  public postedMessages: any[] = [];
  private static channels: Map<string, Set<ControlledBroadcastChannel>> = new Map();
  private listeners: Set<(event: { data: any }) => void> = new Set();

  constructor(name: string) {
    this.name = name;
    if (!ControlledBroadcastChannel.channels.has(name)) {
      ControlledBroadcastChannel.channels.set(name, new Set());
    }
    ControlledBroadcastChannel.channels.get(name)!.add(this);
  }

  postMessage(message: any): void {
    const cloned = structuredClone(message);
    this.postedMessages.push(cloned);
    const peers = ControlledBroadcastChannel.channels.get(this.name);
    if (!peers) return;
    for (const peer of peers) {
      if (peer !== this) {
        setTimeout(() => {
          for (const listener of peer.listeners) {
            listener({ data: structuredClone(cloned) });
          }
        }, 10);
      }
    }
  }

  deliverRaw(message: any): void {
    for (const listener of this.listeners) {
      listener({ data: structuredClone(message) });
    }
  }

  addEventListener(type: 'message', listener: (event: { data: any }) => void): void {
    if (type === 'message') this.listeners.add(listener);
  }

  removeEventListener(type: 'message', listener: (event: { data: any }) => void): void {
    if (type === 'message') this.listeners.delete(listener);
  }

  close(): void {
    this.listeners.clear();
    const peers = ControlledBroadcastChannel.channels.get(this.name);
    if (peers) {
      peers.delete(this);
      if (peers.size === 0) ControlledBroadcastChannel.channels.delete(this.name);
    }
  }

  static resetAll(): void {
    ControlledBroadcastChannel.channels.clear();
  }
}

describe('kdsAudioLeader lifecycle, standby, epoch, and no-BC hardening', () => {
  const originalBC = (globalThis as any).BroadcastChannel;

  beforeEach(() => {
    ControlledBroadcastChannel.resetAll();
    resetKdsAudioLeaderManagerForTests();
    safeStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    resetKdsAudioLeaderManagerForTests();
    (globalThis as any).BroadcastChannel = originalBC;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Tab A resigns and enters standby when last subscriber leaves, never self-resurrects, and Tab B promotes', async () => {
    let chA!: ControlledBroadcastChannel;
    let chB!: ControlledBroadcastChannel;

    const tabA = new KdsAudioLeaderElection({
      channelName: 'spa_lifecycle_test',
      tabId: 'tab_a',
      queryTimeout: 50,
      claimTimeout: 30,
      heartbeatInterval: 1000,
      heartbeatTimeout: 3500,
      startInStandby: true,
      channelFactory: (name) => {
        chA = new ControlledBroadcastChannel(name);
        return chA;
      },
    });

    const tabB = new KdsAudioLeaderElection({
      channelName: 'spa_lifecycle_test',
      tabId: 'tab_b',
      queryTimeout: 50,
      claimTimeout: 30,
      heartbeatInterval: 1000,
      heartbeatTimeout: 3500,
      startInStandby: true,
      channelFactory: (name) => {
        chB = new ControlledBroadcastChannel(name);
        return chB;
      },
    });

    // Tab A mounts KDS first -> becomes Leader
    const unsubA = tabA.subscribe(vi.fn());
    await vi.advanceTimersByTimeAsync(120);
    expect(tabA.isLeader()).toBe(true);

    // Tab B mounts KDS second -> becomes Follower
    const unsubB = tabB.subscribe(vi.fn());
    await vi.advanceTimersByTimeAsync(120);
    expect(tabB.isLeader()).toBe(false);
    expect(tabB.getLeaderId()).toBe('tab_a');

    chA.postedMessages = [];

    // Tab A navigates away from KDS in SPA (subscriber count drops 1 -> 0)
    unsubA();
    expect(tabA.isLeader()).toBe(false);
    expect(tabA.getLeaderId()).toBeNull();
    expect(chA.postedMessages.some((m) => m.type === 'RESIGN_LEADERSHIP' && m.leaderId === 'tab_a')).toBe(true);

    // Advance past message delivery & jitter -> Tab B promotes
    await vi.advanceTimersByTimeAsync(250);
    expect(tabB.isLeader()).toBe(true);

    // Tab A must NOT send any HEARTBEAT while in standby
    expect(chA.postedMessages.filter((m) => m.type === 'HEARTBEAT')).toHaveLength(0);

    // Even if Tab B also leaves and > 3500ms passes, Tab A in standby MUST NOT self-resurrect
    unsubB();
    await vi.advanceTimersByTimeAsync(5000);
    expect(tabA.isLeader()).toBe(false);
    expect(tabA.getLeaderId()).toBeNull();
    expect(chA.postedMessages.filter((m) => m.type === 'HEARTBEAT')).toHaveLength(0);

    // When Tab A returns to KDS (subscribers 0 -> 1), it participates again and elects cleanly
    const unsubA2 = tabA.subscribe(vi.fn());
    await vi.advanceTimersByTimeAsync(150);
    expect(tabA.isLeader()).toBe(true);

    unsubA2();
    tabA.destroy();
    tabB.destroy();
  });

  it('becomes leader immediately with zero idle intervals when BroadcastChannel is unavailable', () => {
    (globalThis as any).BroadcastChannel = undefined;
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    const mgr = new KdsAudioLeaderElection({
      tabId: 'solo_no_bc',
      heartbeatInterval: 1500,
      queryTimeout: 400,
    });

    expect(mgr.isLeader()).toBe(true);
    expect(mgr.getLeaderId()).toBe('solo_no_bc');
    expect(setIntervalSpy).not.toHaveBeenCalled();
    expect(setTimeoutSpy).not.toHaveBeenCalled();

    mgr.destroy();
  });

  it('resolves preemptive claimLeadership(true) race using monotonic epoch so stale HEARTBEAT cannot demote Tab B', async () => {
    let chA!: ControlledBroadcastChannel;
    let chB!: ControlledBroadcastChannel;

    const tabA = new KdsAudioLeaderElection({
      channelName: 'epoch_race_test',
      tabId: 'tab_a_older',
      queryTimeout: 50,
      claimTimeout: 30,
      heartbeatInterval: 1500,
      heartbeatTimeout: 3500,
      channelFactory: (name) => {
        chA = new ControlledBroadcastChannel(name);
        return chA;
      },
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(tabA.isLeader()).toBe(true);

    // Advance clock so Tab B has a strictly newer createdAt timestamp
    await vi.advanceTimersByTimeAsync(500);

    const tabB = new KdsAudioLeaderElection({
      channelName: 'epoch_race_test',
      tabId: 'tab_b_newer',
      queryTimeout: 50,
      claimTimeout: 30,
      heartbeatInterval: 1500,
      heartbeatTimeout: 3500,
      channelFactory: (name) => {
        chB = new ControlledBroadcastChannel(name);
        return chB;
      },
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(tabB.isLeader()).toBe(false);

    // Tab B force-claims leadership (epoch increments from 0 -> 1)
    tabB.claimLeadership(true);
    expect(tabB.isLeader()).toBe(true);

    // In the same millisecond, a stale in-flight HEARTBEAT (epoch 0, older createdAt) arrives from Tab A
    chB.deliverRaw({
      type: 'HEARTBEAT',
      leaderId: 'tab_a_older',
      timestamp: Date.now(),
      createdAt: Date.now() - 600,
      epoch: 0,
    });

    // Tab B MUST remain Leader thanks to higher epoch
    expect(tabB.isLeader()).toBe(true);
    expect(tabB.getLeaderId()).toBe('tab_b_newer');

    await vi.advanceTimersByTimeAsync(50);
    expect(tabA.isLeader()).toBe(false);
    expect(tabA.getLeaderId()).toBe('tab_b_newer');

    tabA.destroy();
    tabB.destroy();
  });

  it('shouldPlayCashierChime suppresses chime when a KDS Leader is active and deduplicates duplicate batches', () => {
    (globalThis as any).BroadcastChannel = undefined;
    const mgr = getKdsAudioLeaderManager();
    expect(mgr.isLeader()).toBe(false);

    // No KDS leader active -> first chime allowed, duplicate batch within 2s suppressed
    expect(shouldPlayCashierChime(['ord-1'])).toBe(true);
    expect(shouldPlayCashierChime(['ord-1'])).toBe(false);
    expect(shouldPlayCashierChime(['ord-2'])).toBe(true);

    // When a KDS leader is active -> suppressed
    mgr.promoteToLeader();
    expect(shouldPlayCashierChime(['ord-3'])).toBe(false);
  });

  it('useKdsAudioLeader returns referentially stable claimLeadership and resignLeadership across re-renders', () => {
    (globalThis as any).BroadcastChannel = undefined;
    const { result, rerender } = renderHook(() => useKdsAudioLeader());
    const initialClaim = result.current.claimLeadership;
    const initialResign = result.current.resignLeadership;

    act(() => {
      rerender();
    });

    expect(result.current.claimLeadership).toBe(initialClaim);
    expect(result.current.resignLeadership).toBe(initialResign);
  });
});
