import React from 'react';
import { QrCode } from 'lucide-react';
import { TableConfig } from '../../../types';
import { useDashboardStore } from '../../../stores/dashboard/useDashboardStore';
import { useShallow } from 'zustand/react/shallow';
import { FloorMapCanvas } from './FloorMapCanvas';
import { TableGridView } from './TableGridView';

export interface CashierFloorPlanProps {
  tables: TableConfig[];
  tableLayoutMode: 'grid' | 'floormap';
  setTableLayoutMode: React.Dispatch<React.SetStateAction<'grid' | 'floormap'>>;
  snapToGrid: boolean;
  setSnapToGrid: React.Dispatch<React.SetStateAction<boolean>>;
  gridSize: number;
  setGridSize: React.Dispatch<React.SetStateAction<number>>;
  isTableLayoutLocked: boolean;
  setIsTableLayoutLocked: React.Dispatch<React.SetStateAction<boolean>>;
  selectedFineTuneTableId: string | null;
  setSelectedFineTuneTableId: React.Dispatch<React.SetStateAction<string | null>>;
  localTablePositions: Record<string, { x: number; y: number }>;
  handleTableMouseDown: (e: React.MouseEvent, tableId: string) => void;
  handleTableTouchStart: (e: React.TouchEvent, tableId: string) => void;
  handleFineTunePosition: (dx: number, dy: number) => Promise<void>;
  triggerEditTableMode: (table: TableConfig) => void;
  onUpdateTableStatus?: (
    id: string,
    updates: Partial<Omit<TableConfig, 'id' | 'qrCodeUrl'>>
  ) => Promise<{ success: boolean; error?: string }>;
  onDeleteTable: (id: string) => Promise<{ success: boolean; error?: string }>;
}

export const CashierFloorPlan: React.FC<CashierFloorPlanProps> = ({
  tables,
  tableLayoutMode,
  setTableLayoutMode,
  snapToGrid,
  setSnapToGrid,
  gridSize,
  setGridSize,
  isTableLayoutLocked,
  setIsTableLayoutLocked,
  selectedFineTuneTableId,
  setSelectedFineTuneTableId,
  localTablePositions,
  handleTableMouseDown,
  handleTableTouchStart,
  handleFineTunePosition,
  triggerEditTableMode,
  onUpdateTableStatus,
  onDeleteTable,
}) => {
  const {
    setIsTableFormOpen,
    setEditingTableObj,
    tableToDeleteId,
    setTableToDeleteId,
  } = useDashboardStore(
    useShallow((s) => ({
      setIsTableFormOpen: s.setIsTableFormOpen,
      setEditingTableObj: s.setEditingTableObj,
      tableToDeleteId: s.tableToDeleteId,
      setTableToDeleteId: s.setTableToDeleteId,
    }))
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center border-b border-white/5 pb-2">
        <div className="flex items-center space-x-1.5">
          <QrCode size={15} className="text-[#E5B453]" />
          <h4 className="font-bold text-sm">🥢 餐廳客用桌席與 QR Code 連結設定</h4>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingTableObj(null);
            setIsTableFormOpen(true);
          }}
          className="bg-white/5 hover:bg-white/10 border border-white/10 text-white px-2.5 py-1.5 rounded text-xs transition font-extrabold cursor-pointer"
        >
          新增桌次定位 Add
        </button>
      </div>

      {/* Table View Layout Mode Selector */}
      <div className="flex items-center justify-between bg-black/45 border border-white/5 p-1 rounded-xl max-w-md">
        <button
          type="button"
          onClick={() => setTableLayoutMode('floormap')}
          className={`flex-1 py-1.5 px-3.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            tableLayoutMode === 'floormap'
              ? 'bg-[#E5B453] text-[#0C0C0C] font-extrabold shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <span>🗺️ 餐廳平面排桌圖 Floor Map</span>
        </button>
        <button
          type="button"
          onClick={() => setTableLayoutMode('grid')}
          className={`flex-1 py-1.5 px-3.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            tableLayoutMode === 'grid'
              ? 'bg-[#E5B453] text-[#0C0C0C] font-extrabold shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <span>📋 傳統卡片列表 Grid View</span>
        </button>
      </div>

      {tableLayoutMode === 'floormap' && (
        <FloorMapCanvas
          tables={tables}
          snapToGrid={snapToGrid}
          setSnapToGrid={setSnapToGrid}
          gridSize={gridSize}
          setGridSize={setGridSize}
          isTableLayoutLocked={isTableLayoutLocked}
          setIsTableLayoutLocked={setIsTableLayoutLocked}
          selectedFineTuneTableId={selectedFineTuneTableId}
          setSelectedFineTuneTableId={setSelectedFineTuneTableId}
          localTablePositions={localTablePositions}
          handleTableMouseDown={handleTableMouseDown}
          handleTableTouchStart={handleTableTouchStart}
          handleFineTunePosition={handleFineTunePosition}
          onUpdateTableStatus={onUpdateTableStatus}
        />
      )}

      {tableLayoutMode === 'grid' && (
        <TableGridView
          tables={tables}
          tableToDeleteId={tableToDeleteId}
          setTableToDeleteId={setTableToDeleteId}
          triggerEditTableMode={triggerEditTableMode}
          onUpdateTableStatus={onUpdateTableStatus}
          onDeleteTable={onDeleteTable}
        />
      )}
    </div>
  );
};
