import React, { useState, useEffect } from 'react';
import { TableConfig } from '../../types';
import VersionInput from './VersionInput';
import { MemberDirectoryCard } from './members/MemberDirectoryCard';
import { StaffPinCard } from './members/StaffPinCard';
import { MinSpendCard } from './members/MinSpendCard';
import { MemberProgramConfigCard } from './members/MemberProgramConfigCard';
import { CustomerNoticeCard } from './members/CustomerNoticeCard';
import { SystemSanitizeCard } from './members/SystemSanitizeCard';
import { OperatingHoursCard } from './members/OperatingHoursCard';
import { QrNfcManagerCard } from './members/QrNfcManagerCard';

export interface ManagerMembersTabProps {
  membersList: any[];
  setAddMemberModalOpen: (open: boolean) => void;
  handleAdjustPoints: (email: string) => void;
  handleDeleteMember: (email: string) => void;
  minSpend?: number;
  onUpdateMinSpend?: (spend: number) => Promise<{ success: boolean; error?: string }>;
  memberPointsRatio?: number;
  memberVipThreshold?: number;
  memberVipDiscountRate?: number;
  memberEnablePointsDiscount?: boolean;
  memberPointsRedeemRate?: number;
  memberRewards?: any[];
  onUpdateMemberConfig?: () => Promise<void>;
  menuItems: any[];
  customerNotice?: string;
  onUpdateCustomerNotice?: (notice: string) => Promise<{ success: boolean; error?: string }>;
  operatingHours?: any[];
  restDays?: string[];
  onUpdateOperatingHours?: (hours: any[], days: string[]) => Promise<{ success: boolean; error?: string }>;
  tables: TableConfig[];
  selectedQrPreviewId?: string;
  setSelectedQrPreviewId?: (id: string) => void;
  copiedTableId?: string | null;
  setCopiedTableId?: (id: string | null) => void;
}

export const ManagerMembersTab: React.FC<ManagerMembersTabProps> = ({
  membersList,
  setAddMemberModalOpen,
  handleAdjustPoints,
  handleDeleteMember,
  minSpend = 200,
  onUpdateMinSpend,
  memberPointsRatio = 20,
  memberVipThreshold = 1000,
  memberVipDiscountRate = 0.9,
  memberEnablePointsDiscount = true,
  memberPointsRedeemRate = 1,
  memberRewards = [],
  onUpdateMemberConfig,
  menuItems,
  customerNotice = '',
  onUpdateCustomerNotice,
  operatingHours = [],
  restDays = [],
  onUpdateOperatingHours,
  tables,
  selectedQrPreviewId: extSelectedQrPreviewId,
  setSelectedQrPreviewId: extSetSelectedQrPreviewId,
  copiedTableId: extCopiedTableId,
  setCopiedTableId: extSetCopiedTableId,
}) => {
  // Shared live preview states between MemberDirectoryCard KPIs and MemberProgramConfigCard
  const [tempPointsRatio, setTempPointsRatio] = useState<number>(memberPointsRatio);
  const [tempVipThreshold, setTempVipThreshold] = useState<number>(memberVipThreshold);
  const [tempVipDiscountRate, setTempVipDiscountRate] = useState<number>(memberVipDiscountRate);
  const [tempEnablePointsDiscount, setTempEnablePointsDiscount] = useState<boolean>(
    memberEnablePointsDiscount
  );
  const [tempPointsRedeemRate, setTempPointsRedeemRate] = useState<number>(memberPointsRedeemRate);

  useEffect(() => {
    setTempPointsRatio(memberPointsRatio);
  }, [memberPointsRatio]);
  useEffect(() => {
    setTempVipThreshold(memberVipThreshold);
  }, [memberVipThreshold]);
  useEffect(() => {
    setTempVipDiscountRate(memberVipDiscountRate);
  }, [memberVipDiscountRate]);
  useEffect(() => {
    setTempEnablePointsDiscount(memberEnablePointsDiscount);
  }, [memberEnablePointsDiscount]);
  useEffect(() => {
    setTempPointsRedeemRate(memberPointsRedeemRate);
  }, [memberPointsRedeemRate]);

  const [internalSelectedQrPreviewId, setInternalSelectedQrPreviewId] = useState<string>('1');
  const [internalCopiedTableId, setInternalCopiedTableId] = useState<string | null>(null);

  const selectedQrPreviewId =
    extSelectedQrPreviewId !== undefined ? extSelectedQrPreviewId : internalSelectedQrPreviewId;
  const setSelectedQrPreviewId = extSetSelectedQrPreviewId || setInternalSelectedQrPreviewId;
  const copiedTableId = extCopiedTableId !== undefined ? extCopiedTableId : internalCopiedTableId;
  const setCopiedTableId = extSetCopiedTableId || setInternalCopiedTableId;

  return (
    <div className="space-y-6 animate-fadeIn text-left" id="subtab-section-members">
      <MemberDirectoryCard
        membersList={membersList}
        setAddMemberModalOpen={setAddMemberModalOpen}
        handleAdjustPoints={handleAdjustPoints}
        handleDeleteMember={handleDeleteMember}
        vipThreshold={tempVipThreshold}
        vipDiscountRate={tempVipDiscountRate}
        enablePointsDiscount={tempEnablePointsDiscount}
        pointsRedeemRate={tempPointsRedeemRate}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <StaffPinCard />
        <MinSpendCard minSpend={minSpend} onUpdateMinSpend={onUpdateMinSpend} />
        <MemberProgramConfigCard
          tempPointsRatio={tempPointsRatio}
          setTempPointsRatio={setTempPointsRatio}
          tempVipThreshold={tempVipThreshold}
          setTempVipThreshold={setTempVipThreshold}
          tempVipDiscountRate={tempVipDiscountRate}
          setTempVipDiscountRate={setTempVipDiscountRate}
          tempEnablePointsDiscount={tempEnablePointsDiscount}
          setTempEnablePointsDiscount={setTempEnablePointsDiscount}
          tempPointsRedeemRate={tempPointsRedeemRate}
          setTempPointsRedeemRate={setTempPointsRedeemRate}
          memberRewards={memberRewards}
          menuItems={menuItems}
          onUpdateMemberConfig={onUpdateMemberConfig}
        />
        <CustomerNoticeCard
          customerNotice={customerNotice}
          onUpdateCustomerNotice={onUpdateCustomerNotice}
        />
        <VersionInput />
        <SystemSanitizeCard />
        <OperatingHoursCard
          operatingHours={operatingHours}
          restDays={restDays}
          onUpdateOperatingHours={onUpdateOperatingHours}
        />
      </div>

      <QrNfcManagerCard
        tables={tables}
        selectedQrPreviewId={selectedQrPreviewId}
        setSelectedQrPreviewId={setSelectedQrPreviewId}
        copiedTableId={copiedTableId}
        setCopiedTableId={setCopiedTableId}
      />
    </div>
  );
};
