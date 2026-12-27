import { useState, useEffect } from 'react';
import {
  isAudioLeader,
  getAudioLeaderId,
  getAudioTabId,
  claimAudioLeadership,
  resignAudioLeadership,
  subscribeAudioLeader,
} from '../utils/kdsAudioLeader';

export interface UseKdsAudioLeaderReturn {
  isLeader: boolean;
  leaderId: string | null;
  tabId: string;
  claimLeadership: (force?: boolean) => void;
  resignLeadership: (options?: { standby?: boolean }) => void;
}

const stableClaimLeadership = (force: boolean = true) => {
  claimAudioLeadership(force);
};

const stableResignLeadership = (options?: { standby?: boolean }) => {
  resignAudioLeadership(options);
};

export function useKdsAudioLeader(): UseKdsAudioLeaderReturn {
  const [isLeader, setIsLeader] = useState<boolean>(() => isAudioLeader());
  const [leaderId, setLeaderId] = useState<string | null>(() => getAudioLeaderId());
  const tabId = getAudioTabId();

  useEffect(() => {
    const unsubscribe = subscribeAudioLeader((newIsLeader) => {
      setIsLeader(newIsLeader);
      setLeaderId(getAudioLeaderId());
    });

    setIsLeader(isAudioLeader());
    setLeaderId(getAudioLeaderId());

    return () => {
      unsubscribe();
    };
  }, []);

  return {
    isLeader,
    leaderId,
    tabId,
    claimLeadership: stableClaimLeadership,
    resignLeadership: stableResignLeadership,
  };
}
