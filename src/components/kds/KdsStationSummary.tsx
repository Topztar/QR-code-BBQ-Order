import React from 'react';
import { MenuItem, Category, Ingredient, Language } from '../../types';
import { KdsEmergencyPauseCard } from './summary/KdsEmergencyPauseCard';
import { KdsMenuInventoryCard } from './summary/KdsMenuInventoryCard';
import { KdsLanPrinterCard } from './summary/KdsLanPrinterCard';

export interface KdsStationSummaryProps {
  servicePaused: boolean;
  onToggleServicePause?: (paused: boolean) => Promise<void> | void;
  categories: Category[];
  menuItems: MenuItem[];
  ingredients: Ingredient[];
  currentLang: Language;
  onToggleMenuItemAvailability?: (id: string) => Promise<void>;
  onAdjustIngredientStock?: (
    ingredientId: string,
    quantityChanged: number,
    note: string
  ) => Promise<void>;
  printerIp: string;
  onUpdatePrinterIp: (ip: string) => Promise<{ success: boolean; error?: string }>;
  pingState: {
    reachable: boolean;
    loading: boolean;
    error?: string | null;
    lastChecked?: string;
    skipped?: boolean;
  };
  triggerPrinterPing: (ip: string) => Promise<void>;
  handleRetryPing: () => Promise<void>;
  handleSkipPing: () => void;
  printLogs: any[];
  onClearPrintLogs: () => void;
  onPrintTestPage: (type?: any, customSettings?: any) => Promise<any>;
  setPrintConfirmData: (data: any) => void;
}

export const KdsStationSummary: React.FC<KdsStationSummaryProps> = React.memo(({
  servicePaused,
  onToggleServicePause,
  categories,
  menuItems,
  ingredients,
  currentLang,
  onToggleMenuItemAvailability,
  onAdjustIngredientStock,
  printerIp,
  onUpdatePrinterIp,
  pingState,
  triggerPrinterPing,
  handleRetryPing,
  handleSkipPing,
  printLogs,
  onClearPrintLogs,
  onPrintTestPage,
  setPrintConfirmData,
}) => {
  return (
    <div className="space-y-4 font-sans">
      <KdsEmergencyPauseCard
        servicePaused={servicePaused}
        onToggleServicePause={onToggleServicePause}
      />

      <KdsMenuInventoryCard
        categories={categories}
        menuItems={menuItems}
        ingredients={ingredients}
        currentLang={currentLang}
        onToggleMenuItemAvailability={onToggleMenuItemAvailability}
        onAdjustIngredientStock={onAdjustIngredientStock}
      />

      <KdsLanPrinterCard
        printerIp={printerIp}
        onUpdatePrinterIp={onUpdatePrinterIp}
        pingState={pingState}
        triggerPrinterPing={triggerPrinterPing}
        handleRetryPing={handleRetryPing}
        handleSkipPing={handleSkipPing}
        printLogs={printLogs}
        onClearPrintLogs={onClearPrintLogs}
        onPrintTestPage={onPrintTestPage}
        setPrintConfirmData={setPrintConfirmData}
      />
    </div>
  );
});
