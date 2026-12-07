import { StateCreator } from 'zustand';
import { DashboardStore, TableSlice } from './types';

export const createTableSlice: StateCreator<
  DashboardStore,
  [],
  [],
  TableSlice
> = (set) => ({
  isTableFormOpen: false,
  setIsTableFormOpen: (val) => set({ isTableFormOpen: val }),
  
  editingTableObj: null,
  setEditingTableObj: (obj) => set({ editingTableObj: obj }),
  
  // Deprecated no-op shims retained for ManagerDashboard compatibility; TableSettingModal state lives in ManagerModalContainer
  setTableError: () => {},
  setTableSuccess: () => {},
  
  selectedFineTuneTableId: null,
  setSelectedFineTuneTableId: (id) => set({ selectedFineTuneTableId: id }),
  

  
  tableToDeleteId: null,
  setTableToDeleteId: (id) => set({ tableToDeleteId: id }),
  
  reservationToDeleteId: null,
  setReservationToDeleteId: (id) => set({ reservationToDeleteId: id }),
  
  editingOrderTableId: null,
  setEditingOrderTableId: (id) => set({ editingOrderTableId: id }),
  
  editingOrderTableValue: '',
  setEditingOrderTableValue: (val) => set({ editingOrderTableValue: val }),
});
