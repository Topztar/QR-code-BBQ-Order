import fs from 'fs';
import path from 'path';
import { initializeApp as initializeClientApp, getApps as getClientApps } from 'firebase/app';
import {
  getFirestore as getClientFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { Order, Ingredient, MenuItem, Category, TableConfig, Reservation } from '../types';
import { INITIAL_MENU, type LocalServerState } from './seedData';
import { sanitizeMenu, sortByOrderIndex } from './stateHelpers';

export function initLocalClientFirestore(disableFirebaseSync: boolean): any {
  if (disableFirebaseSync) {
    console.log(
      '⛔ [Sabay Firebase] Firebase synchronization is STOPPED by user directive. Operating strictly in local server storage mode.'
    );
    return null;
  }

  try {
    const firebaseConfigPath = path.join(process.cwd(), 'firebase-applet-config.json');
    let firebaseConfig: any = {};
    if (fs.existsSync(firebaseConfigPath)) {
      firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));
    }

    const clientConfig = {
      apiKey: firebaseConfig.apiKey,
      authDomain: firebaseConfig.authDomain,
      projectId: firebaseConfig.projectId,
      storageBucket: firebaseConfig.storageBucket,
      messagingSenderId: firebaseConfig.messagingSenderId,
      appId: firebaseConfig.appId,
    };

    if (clientConfig.projectId && clientConfig.apiKey) {
      const clientApp =
        getClientApps().length === 0 ? initializeClientApp(clientConfig) : getClientApps()[0];
      const databaseId = firebaseConfig.firestoreDatabaseId;
      const firestoreDb = databaseId
        ? getClientFirestore(clientApp, databaseId)
        : getClientFirestore(clientApp);
      console.log(
        `[Sabay Firebase] Successfully initialized Client Firestore with DB ID: ${databaseId || 'default'}`
      );
      return firestoreDb;
    }
    console.warn('[Sabay Firebase] Firebase credentials missing or incomplete. Skipping initialization.');
  } catch (err) {
    console.error('[Sabay Firebase] Failed to initialize Client Firestore:', err);
  }
  return null;
}

function cleanUndefined(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (obj instanceof Date) return obj;
  if (Array.isArray(obj)) return obj.map((item) => cleanUndefined(item));
  if (typeof obj === 'object') {
    const cleaned: any = {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val !== undefined) {
        cleaned[key] = cleanUndefined(val);
      }
    }
    return cleaned;
  }
  return obj;
}

export async function saveStateToFirestore(firestoreDb: any, state: LocalServerState): Promise<void> {
  if (!firestoreDb) return;
  try {
    const syncCollection = async (
      collName: string,
      items: any[],
      idKey: string = 'id',
      addOrderIndex: boolean = false
    ) => {
      const collRef = collection(firestoreDb, collName);
      const snapshot = await getDocs(collRef);
      const liveIds = new Set(items.map((item) => item[idKey]));

      const batch = writeBatch(firestoreDb);
      snapshot.forEach((snapDoc: any) => {
        if (!liveIds.has(snapDoc.id)) {
          batch.delete(snapDoc.ref);
        }
      });

      items.forEach((item, index) => {
        const payload = addOrderIndex ? { ...item, orderIndex: index } : item;
        batch.set(doc(firestoreDb, collName, item[idKey]), cleanUndefined(payload));
      });

      await batch.commit();
    };

    await syncCollection('categories', state.liveCategories, 'id', true);
    await syncCollection('menu', state.liveMenu, 'id', true);
    await syncCollection('ingredients', state.liveIngredients, 'id', false);
    await syncCollection('tables', state.liveTables, 'id', false);
    await syncCollection('reservations', state.liveReservations, 'id', false);

    const orderChunks: Order[][] = [];
    for (let i = 0; i < state.liveOrders.length; i += 400) {
      orderChunks.push(state.liveOrders.slice(i, i + 400));
    }
    for (const chunk of orderChunks) {
      const batch = writeBatch(firestoreDb);
      chunk.forEach((order) => {
        batch.set(doc(firestoreDb, 'orders', order.id), cleanUndefined(order), { merge: true });
      });
      await batch.commit();
    }

    await setDoc(
      doc(firestoreDb, 'settings', 'system'),
      cleanUndefined({
        liveStaffPin: state.liveStaffPin,
        livePrinterIp: state.printerStateManager.getPrinterIp(),
        liveTakeoutSeq: state.liveTakeoutSeq,
        lastTakeoutDate: state.lastTakeoutDate,
        liveMinSpendPerPerson: state.liveMinSpendPerPerson,
        liveOperatingHours: state.liveOperatingHours,
        liveRestDays: state.liveRestDays,
        liveCustomerNotice: state.liveCustomerNotice,
        liveServicePaused: state.liveServicePaused,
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
        liveSystemVersion: state.liveSystemVersion,
      })
    );

    await setDoc(
      doc(firestoreDb, 'settings', 'logs'),
      cleanUndefined({
        inventoryLogs: state.inventoryLogs.slice(-100),
        printLogs: state.printLogs.slice(-100),
        promoNotifications: state.promoNotifications.slice(-100),
      })
    );

    console.log('[Sabay Firebase] ✓ Successfully saved system state to Firestore.');
  } catch (error) {
    console.error('[Sabay Firebase] Error saving state to Firestore:', error);
  }
}

export async function loadStateFromFirestore(firestoreDb: any, state: LocalServerState): Promise<boolean> {
  if (!firestoreDb) {
    console.log('[Sabay Firebase] Firestore is not initialized, skipping cloud load.');
    return false;
  }
  try {
    console.log('[Sabay Firebase] Loading state from Firestore collections...');

    const categoriesSnapshot = await getDocs(collection(firestoreDb, 'categories'));
    if (!categoriesSnapshot.empty) {
      const cats: Category[] = [];
      categoriesSnapshot.forEach((snapDoc: any) => {
        cats.push(snapDoc.data() as Category);
      });
      cats.sort(sortByOrderIndex);
      cats.forEach((cat) => {
        const defCat = state.defaultCategories.find((c) => c.id === cat.id);
        if (defCat) {
          cat.name = { ...defCat.name, ...cat.name };
        }
      });
      state.liveCategories = cats;
    }

    const menuSnapshot = await getDocs(collection(firestoreDb, 'menu'));
    if (!menuSnapshot.empty) {
      const menu: MenuItem[] = [];
      menuSnapshot.forEach((snapDoc: any) => {
        menu.push(snapDoc.data() as MenuItem);
      });
      menu.sort(sortByOrderIndex);
      sanitizeMenu(menu);
      const TRANSLATION_LANGS = ['ko', 'ja', 'th', 'vi', 'ru', 'es'] as const;
      menu.forEach((item) => {
        const defItem = INITIAL_MENU.find((i) => i.id === item.id);
        if (defItem) {
          const cleanName = { ...item.name } as Record<string, string>;
          TRANSLATION_LANGS.forEach((lang) => {
            if (cleanName[lang] !== undefined && cleanName[lang] === cleanName['zh']) {
              delete cleanName[lang];
            }
          });
          const cleanDesc = { ...item.description } as Record<string, string>;
          TRANSLATION_LANGS.forEach((lang) => {
            if (cleanDesc[lang] !== undefined && cleanDesc[lang] === cleanDesc['zh']) {
              delete cleanDesc[lang];
            }
          });
          item.name = { ...defItem.name, ...cleanName };
          item.description = { ...defItem.description, ...cleanDesc };
        }
      });
      state.liveMenu = menu;
    }

    const ingredientsSnapshot = await getDocs(collection(firestoreDb, 'ingredients'));
    if (!ingredientsSnapshot.empty) {
      const ings: Ingredient[] = [];
      ingredientsSnapshot.forEach((snapDoc: any) => {
        ings.push(snapDoc.data() as Ingredient);
      });
      state.liveIngredients = ings;
    }

    const tablesSnapshot = await getDocs(collection(firestoreDb, 'tables'));
    if (!tablesSnapshot.empty) {
      const tbls: TableConfig[] = [];
      tablesSnapshot.forEach((snapDoc: any) => {
        tbls.push(snapDoc.data() as TableConfig);
      });
      state.liveTables = tbls;
    }

    const reservationsSnapshot = await getDocs(collection(firestoreDb, 'reservations'));
    if (!reservationsSnapshot.empty) {
      const rsvs: Reservation[] = [];
      reservationsSnapshot.forEach((snapDoc: any) => {
        rsvs.push(snapDoc.data() as Reservation);
      });
      state.liveReservations = rsvs;
    }

    const ordersSnapshot = await getDocs(collection(firestoreDb, 'orders'));
    if (!ordersSnapshot.empty) {
      const ords: Order[] = [];
      ordersSnapshot.forEach((snapDoc: any) => {
        const orderData = snapDoc.data() as Order;
        if (!orderData.id) orderData.id = snapDoc.id;
        ords.push(orderData);
      });
      ords.sort((a, b) => {
        const numA = parseInt(String(a?.id || '').replace(/\D/g, ''), 10) || 0;
        const numB = parseInt(String(b?.id || '').replace(/\D/g, ''), 10) || 0;
        return numA - numB;
      });
      state.liveOrders = ords;
    }

    const systemDoc = await getDoc(doc(firestoreDb, 'settings', 'system'));
    if (systemDoc.exists()) {
      const sys = systemDoc.data();
      if (sys.liveStaffPin !== undefined) state.liveStaffPin = String(sys.liveStaffPin);
      if (sys.livePrinterIp !== undefined) state.printerStateManager.setPrinterIp(String(sys.livePrinterIp));
      if (sys.liveTakeoutSeq !== undefined) state.liveTakeoutSeq = Number(sys.liveTakeoutSeq);
      if (sys.lastTakeoutDate !== undefined) state.lastTakeoutDate = String(sys.lastTakeoutDate);
      if (sys.liveMinSpendPerPerson !== undefined) state.liveMinSpendPerPerson = Number(sys.liveMinSpendPerPerson);
      if (sys.liveOperatingHours !== undefined) state.liveOperatingHours = sys.liveOperatingHours;
      if (sys.liveRestDays !== undefined) state.liveRestDays = sys.liveRestDays;
      if (sys.liveCustomerNotice !== undefined) state.liveCustomerNotice = String(sys.liveCustomerNotice);
      if (sys.liveServicePaused !== undefined) state.liveServicePaused = !!sys.liveServicePaused;
      if (sys.liveOptionRules !== undefined) state.liveOptionRules = sys.liveOptionRules;
      if (sys.livePrinterSettings !== undefined && !Array.isArray(sys.livePrinterSettings)) {
        if (sys.livePrinterSettings.kitchen) state.printerStateManager.updateKitchenSettings(sys.livePrinterSettings.kitchen);
        if (sys.livePrinterSettings.bill) state.printerStateManager.updateBillSettings(sys.livePrinterSettings.bill);
      }
      if (sys.livePromoCombo !== undefined) state.livePromoCombo = sys.livePromoCombo;
      if (sys.livePromoCombos !== undefined) state.livePromoCombos = sys.livePromoCombos;
      if (sys.livePopularItemIds !== undefined) state.livePopularItemIds = sys.livePopularItemIds;
      if (sys.liveMemberPointsRatio !== undefined) state.liveMemberPointsRatio = Number(sys.liveMemberPointsRatio);
      if (sys.liveMemberVipThreshold !== undefined) state.liveMemberVipThreshold = Number(sys.liveMemberVipThreshold);
      if (sys.liveMemberVipDiscountRate !== undefined) state.liveMemberVipDiscountRate = Number(sys.liveMemberVipDiscountRate);
      if (sys.liveMemberEnablePointsDiscount !== undefined) state.liveMemberEnablePointsDiscount = !!sys.liveMemberEnablePointsDiscount;
      if (sys.liveMemberPointsRedeemRate !== undefined) state.liveMemberPointsRedeemRate = Number(sys.liveMemberPointsRedeemRate);
      if (sys.liveMemberRewards !== undefined) state.liveMemberRewards = sys.liveMemberRewards;
      if (sys.liveSystemVersion !== undefined) state.liveSystemVersion = String(sys.liveSystemVersion);
    }

    const logsDoc = await getDoc(doc(firestoreDb, 'settings', 'logs'));
    if (logsDoc.exists()) {
      const logs = logsDoc.data();
      if (Array.isArray(logs.inventoryLogs)) state.inventoryLogs = logs.inventoryLogs;
      if (Array.isArray(logs.printLogs)) state.printLogs = logs.printLogs;
      if (Array.isArray(logs.promoNotifications)) state.promoNotifications = logs.promoNotifications;
    }

    if (categoriesSnapshot.empty && menuSnapshot.empty) {
      await saveStateToFirestore(firestoreDb, state);
    }
    return true;
  } catch (error) {
    console.error('[Sabay Firebase] Error loading state from Firestore:', error);
    return false;
  }
}
