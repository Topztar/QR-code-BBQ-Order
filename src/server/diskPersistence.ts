import fs from 'fs';
import path from 'path';
import type { LocalServerState } from './seedData';
import { saveStateToFirestore } from './firestoreSync';
import { sanitizeMenu, sortByOrderIndex } from './stateHelpers';

export const PERSISTENCE_FILE_PATH = path.join(process.cwd(), 'persisted_state.json');

export function createDiskPersistenceController(
  state: LocalServerState,
  getFirestoreDb: () => any
) {
  let saveDiskTimeout: NodeJS.Timeout | null = null;

  function flushStateToDiskNow() {
    try {
      state.liveMenu.forEach((item, index) => {
        item.orderIndex = index;
      });

      const dataToSave = {
        liveMenu: state.liveMenu,
        liveIngredients: state.liveIngredients,
        liveCategories: state.liveCategories,
        liveStaffPin: state.liveStaffPin,
        livePrinterIp: state.printerStateManager.getPrinterIp(),
        liveTables: state.liveTables,
        liveReservations: state.liveReservations,
        liveTakeoutSeq: state.liveTakeoutSeq,
        lastTakeoutDate: state.lastTakeoutDate,
        liveMinSpendPerPerson: state.liveMinSpendPerPerson,
        liveOperatingHours: state.liveOperatingHours,
        liveRestDays: state.liveRestDays,
        liveCustomerNotice: state.liveCustomerNotice,
        liveServicePaused: state.liveServicePaused,
        liveOrders: state.liveOrders,
        inventoryLogs: state.inventoryLogs,
        printLogs: state.printLogs,
        promoNotifications: state.promoNotifications,
        liveOptionRules: state.liveOptionRules,
        livePrinterSettings: state.printerStateManager.getAllSettings(),
        livePromoCombo: state.livePromoCombo,
        livePromoCombos: state.livePromoCombos,
        livePopularItemIds: state.livePopularItemIds,
        liveMemberPointsRatio: state.liveMemberPointsRatio,
        liveMemberVipThreshold: state.liveMemberVipThreshold,
        liveMemberVipDiscountRate: state.liveMemberVipDiscountRate,
        liveMemberEnablePointsDiscount: state.liveMemberEnablePointsDiscount,
        liveMemberPointsRedeemRate: state.liveMemberPointsRedeemRate,
        liveMemberRewards: state.liveMemberRewards,
        liveMembers: state.liveMembers,
        liveNotificationSettings: state.liveNotificationSettings,
        liveSystemVersion: state.liveSystemVersion,
      };
      fs.writeFileSync(PERSISTENCE_FILE_PATH, JSON.stringify(dataToSave, null, 2), 'utf-8');
      console.log('✓ System State fully saved to codebase disk:', PERSISTENCE_FILE_PATH);

      const firestoreDb = getFirestoreDb();
      if (firestoreDb) {
        saveStateToFirestore(firestoreDb, state).catch((err) => {
          console.error('[Sabay Firebase] Async Firestore save failed:', err);
        });
      }
    } catch (error) {
      console.error('Failed to save state to disk:', error);
    }
  }

  function saveStateToDisk() {
    if (saveDiskTimeout) {
      clearTimeout(saveDiskTimeout);
    }
    saveDiskTimeout = setTimeout(() => {
      saveDiskTimeout = null;
      flushStateToDiskNow();
    }, 400);
  }

  process.on('beforeExit', () => {
    if (saveDiskTimeout) {
      flushStateToDiskNow();
    }
  });

  function loadStateFromDisk() {
    try {
      if (!fs.existsSync(PERSISTENCE_FILE_PATH)) return;

      const data = fs.readFileSync(PERSISTENCE_FILE_PATH, 'utf-8').replace(/^\uFEFF/, '');
      if (!data || data.trim() === '') {
        console.warn('[Sabay Warning] Persistence file is empty.');
        return;
      }

      const parsed = JSON.parse(data);
      if (!parsed) return;

      if (Array.isArray(parsed.liveMenu)) {
        state.liveMenu = parsed.liveMenu;
        state.liveMenu.sort(sortByOrderIndex);
        sanitizeMenu(state.liveMenu);
      }
      if (Array.isArray(parsed.liveIngredients)) {
        state.liveIngredients = parsed.liveIngredients;
      }
      if (Array.isArray(parsed.liveCategories)) {
        state.liveCategories = parsed.liveCategories;
        state.liveCategories.sort(sortByOrderIndex);
      }
      if (parsed.liveStaffPin !== undefined && parsed.liveStaffPin !== null) {
        state.liveStaffPin = String(parsed.liveStaffPin);
        if (!/^\d{6}$/.test(state.liveStaffPin)) {
          state.liveStaffPin = '070718';
        }
      }
      if (parsed.livePrinterIp) {
        state.printerStateManager.setPrinterIp(String(parsed.livePrinterIp));
      }
      if (Array.isArray(parsed.liveTables)) {
        state.liveTables = parsed.liveTables.map((t: any) => ({
          ...t,
          status: t.status || 'available',
          preservedFor: t.preservedFor || '',
          mergedWith: t.mergedWith || '',
        }));
      }
      if (Array.isArray(parsed.liveReservations)) {
        state.liveReservations = parsed.liveReservations;
      }
      if (parsed.liveTakeoutSeq !== undefined) {
        state.liveTakeoutSeq = Number(parsed.liveTakeoutSeq);
      }
      if (parsed.lastTakeoutDate) {
        state.lastTakeoutDate = String(parsed.lastTakeoutDate);
      }
      if (parsed.liveMinSpendPerPerson !== undefined) {
        state.liveMinSpendPerPerson = Number(parsed.liveMinSpendPerPerson);
      }
      if (parsed.liveOperatingHours) {
        state.liveOperatingHours = parsed.liveOperatingHours;
      }
      if (parsed.liveRestDays) {
        state.liveRestDays = parsed.liveRestDays;
      }
      if (parsed.liveCustomerNotice !== undefined) {
        state.liveCustomerNotice = String(parsed.liveCustomerNotice);
      }
      if (parsed.liveSystemVersion !== undefined) {
        state.liveSystemVersion = String(parsed.liveSystemVersion);
      }
      if (parsed.liveServicePaused !== undefined) {
        state.liveServicePaused = !!parsed.liveServicePaused;
      }
      if (parsed.liveNotificationSettings) {
        state.liveNotificationSettings = parsed.liveNotificationSettings;
      }
      if (Array.isArray(parsed.liveOrders)) {
        const nowMs = Date.now();
        const oneDayMs = 24 * 60 * 60 * 1000;
        state.liveOrders = parsed.liveOrders.filter((o: any) => {
          if (!o) return false;
          if (o.createdAt) {
            const orderTimeMs = new Date(o.createdAt).getTime();
            if (!isNaN(orderTimeMs) && nowMs - orderTimeMs > oneDayMs) {
              return false;
            }
          }
          return true;
        });
      }
      if (Array.isArray(parsed.inventoryLogs)) {
        state.inventoryLogs = parsed.inventoryLogs;
      }
      if (Array.isArray(parsed.printLogs)) {
        state.printLogs = parsed.printLogs;
      }
      if (Array.isArray(parsed.promoNotifications)) {
        state.promoNotifications = parsed.promoNotifications;
      }
      if (parsed.liveOptionRules) {
        state.liveOptionRules = parsed.liveOptionRules;
      }
      if (parsed.livePrinterSettings && !Array.isArray(parsed.livePrinterSettings)) {
        if (parsed.livePrinterSettings.kitchen) {
          state.printerStateManager.updateKitchenSettings(parsed.livePrinterSettings.kitchen);
        }
        if (parsed.livePrinterSettings.bill) {
          const billSettings = { ...parsed.livePrinterSettings.bill };
          if (billSettings.connectionType === 'LPT' || billSettings.usbPort?.toUpperCase().startsWith('LPT')) {
            if (billSettings.usbPort && !billSettings.usbPort.includes(':')) {
              billSettings.usbPort = `${billSettings.usbPort.toUpperCase()}:`;
            }
          }
          state.printerStateManager.updateBillSettings(billSettings);
        }
      }
      if (parsed.livePromoCombo) {
        state.livePromoCombo = parsed.livePromoCombo;
      }
      if (Array.isArray(parsed.livePromoCombos)) {
        state.livePromoCombos = parsed.livePromoCombos.filter(
          (c: any) => c && c.id !== 'default-combo-1' && c.id !== 'legacy-combo-1' && c.id !== 'legacy-default'
        );
      } else {
        state.livePromoCombos = [];
      }
      if (Array.isArray(parsed.livePopularItemIds)) {
        state.livePopularItemIds = parsed.livePopularItemIds;
      }
      if (parsed.liveMemberPointsRatio !== undefined) {
        state.liveMemberPointsRatio = Number(parsed.liveMemberPointsRatio);
      }
      if (parsed.liveMemberVipThreshold !== undefined) {
        state.liveMemberVipThreshold = Number(parsed.liveMemberVipThreshold);
      }
      if (parsed.liveMemberVipDiscountRate !== undefined) {
        state.liveMemberVipDiscountRate = Number(parsed.liveMemberVipDiscountRate);
      }
      if (parsed.liveMemberEnablePointsDiscount !== undefined) {
        state.liveMemberEnablePointsDiscount = !!parsed.liveMemberEnablePointsDiscount;
      }
      if (parsed.liveMemberPointsRedeemRate !== undefined) {
        state.liveMemberPointsRedeemRate = Number(parsed.liveMemberPointsRedeemRate);
      }
      if (Array.isArray(parsed.liveMemberRewards)) {
        state.liveMemberRewards = parsed.liveMemberRewards;
      }
      if (Array.isArray(parsed.liveMembers)) {
        state.liveMembers = parsed.liveMembers.filter((m: any) => m && m.email);
      }
      console.log('✓ System State fully loaded from codebase disk:', PERSISTENCE_FILE_PATH);
    } catch (error) {
      console.error('Failed to load state from disk (using defaults):', error);
    }
  }

  return {
    flushStateToDiskNow,
    saveStateToDisk,
    loadStateFromDisk,
  };
}
