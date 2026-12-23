import { PRINTER_CONSTANTS } from '@sabay/shared';
import express from 'express';
import { updateStaffPin } from '../auth';
import {
  createGetCachedSettings,
  sendToNetworkPrinter,
  probePrinterTcpReachability,
  createHandleSavePrinterIp,
  createHandleSavePrinterSettings,
} from '../helpers';
import { createDualPrefixRouter, type RouteContext } from './routeHelpers';

export type { RouteContext };

const isPrivateLanIp = (ip: string): boolean =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(String(ip || '').trim());

const isCloudFunctionsRuntime = (): boolean =>
  process.env.FUNCTIONS_EMULATOR !== 'true' &&
  Boolean(process.env.K_SERVICE || process.env.FUNCTION_TARGET);

export function registerPrinterRoutes(app: express.Application, ctx: RouteContext) {
  const { db, requireStaffAuth, sendErrorResponse } = ctx;
  const getCachedSettings = createGetCachedSettings(db);
  const handleSavePrinterIp = createHandleSavePrinterIp(db);
  const handleSavePrinterSettings = createHandleSavePrinterSettings(db);
  const { get, post, put } = createDualPrefixRouter(app);

get('/printer/config', async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=1800');
    const sysData = await getCachedSettings();
    res.json({ ip: sysData?.livePrinterIp || PRINTER_CONSTANTS.DEFAULT_IP });
  } catch (error) {
    sendErrorResponse(res, error);
  }
});

// 15. Print Logs
put('/printer/config', requireStaffAuth, handleSavePrinterIp);
post('/printer/config', requireStaffAuth, handleSavePrinterIp);

// 35. Staff PIN Authentication & Verification Endpoints
post('/printer/pin', requireStaffAuth, async (req, res) => {
  const { currentPin, newPin } = req.body;
  try {
    const result = await updateStaffPin(db, currentPin, newPin, '目前解鎖金鑰輸入錯誤！');
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json({ success: true, message: result.message });
  } catch (error) {
    console.error('Error updating PIN via printer/pin:', error);
    sendErrorResponse(res, error);
  }
});

// Export Express App as Cloud Function

// --- Missing Settings APIs ---

// 38. Save Promo Combo
put('/printer/settings', requireStaffAuth, handleSavePrinterSettings);
post('/printer/settings', requireStaffAuth, handleSavePrinterSettings);

// 41. Option Rules (POST)
post('/printer/test', requireStaffAuth, async (req, res) => {
  try {
    const target = (req.body?.target as 'kitchen' | 'bill' | 'all') || 'all';
    const systemDoc = await db.collection('settings').doc('system').get();
    const sysData = systemDoc.data() || {};
    const livePrinterIp = sysData.livePrinterIp || PRINTER_CONSTANTS.DEFAULT_IP;
    const livePrinterSettings = sysData.livePrinterSettings || { bill: { cashDrawerEnabled: false } };

    let drawerNote = '';
    if ((target === 'bill' || target === 'all') && livePrinterSettings.bill?.cashDrawerEnabled) {
      drawerNote = `\n----------------------------------------\n現金收銀抽屜連動: 啟用 🟢\n觸發驅動: ${livePrinterSettings.bill.cashDrawerDriver || 'Standard ESC/POS Pulse'}\n實體埠口: ${livePrinterSettings.bill.usbPort || 'USB002'}\n`;
    } else {
      drawerNote = `\n----------------------------------------\n現金收銀抽屜連動: 未啟用 ❌\n`;
    }

    const targetLabel = target === 'kitchen' ? '廚房 KDS 工作票印表機' : target === 'bill' ? '前台帳單與收銀明細印表機' : '全機型 (雙機測試)';
    const testTicket = `
========================================
       沙貝燒烤 (${targetLabel} 測試頁)
========================================
測試狀態: 連線傳送 🟢
主機來源: ${req.ip || 'Cloud Function'}
廚房印表機 IP: ${livePrinterSettings.kitchen?.ip || livePrinterIp} (${livePrinterSettings.kitchen?.connectionType || 'IP'})
前台印表機 Port: ${livePrinterSettings.bill?.usbPort || 'LPT1'} (${livePrinterSettings.bill?.connectionType || 'LPT'})
列印時間: ${new Date().toLocaleString()}
----------------------------------------
字型測試 / Font Test:
1. 繁體中文 🇹🇼 - 測試正常 (沙貝沙貝)
2. English 🇺🇸 - OK (Sawatdee!)
3. 泰文 🇹🇭 - ลาบหมูย่างส้มตำ${drawerNote}
========================================
    `.trim();

    const bridgeSuccess = req.body?.bridgeSuccess === true;
    let tcpResult = { success: true, log: bridgeSuccess ? '已由前端透過本機 Check-in POS 橋接器 (127.0.0.1:8060) 成功寫入' : 'Cloud Function 處理完成' };
    if (!bridgeSuccess) {
      const kitchenConn = String(livePrinterSettings.kitchen?.connectionType || 'IP').toUpperCase();
      const kitchenIp = livePrinterSettings.kitchen?.ip || livePrinterIp;
      const billConn = String(livePrinterSettings.bill?.connectionType || 'USB').toUpperCase();
      const billIp = livePrinterSettings.bill?.ip || livePrinterIp;

      if (target === 'kitchen' || target === 'all') {
        if (isCloudFunctionsRuntime() && (kitchenConn !== 'IP' || isPrivateLanIp(kitchenIp))) {
          const endpointLabel = kitchenConn === 'IP'
            ? `${kitchenIp}:${PRINTER_CONSTANTS.DEFAULT_PORT}`
            : (livePrinterSettings.kitchen?.usbPort || kitchenConn);
          tcpResult = {
            success: false,
            log: `雲端直連失敗：雲端環境無法連線店內區域網路/本機印表機 (${kitchenConn} / ${endpointLabel})，請透過本機 POS Bridge (127.0.0.1:8060) 列印。`
          };
        } else {
          tcpResult = await sendToNetworkPrinter(kitchenIp, 9100, testTicket);
        }
      } else if (isCloudFunctionsRuntime() && (billConn !== 'IP' || isPrivateLanIp(billIp))) {
        const endpointLabel = billConn === 'IP'
          ? `${billIp}:${PRINTER_CONSTANTS.DEFAULT_PORT}`
          : (livePrinterSettings.bill?.usbPort || billConn);
        tcpResult = {
          success: false,
          log: `雲端直連失敗：雲端環境無法連線店內前台印表機 (${billConn} / ${endpointLabel})，請透過本機 POS Bridge (127.0.0.1:8060) 列印。`
        };
      }
    }

    const logsDoc = await db.collection('settings').doc('logs').get();
    let printLogs = logsDoc.data()?.printLogs || [];
    printLogs.push({
      id: `pr-${Date.now()}-test`,
      timestamp: new Date().toLocaleTimeString(),
      content: `${testTicket}\n\n[印表機傳送日誌]: ${tcpResult.log}`,
      orderId: 'TEST-PAGE',
      type: target === 'bill' ? 'customer' : 'kitchen',
      success: tcpResult.success
    });
    if (printLogs.length > 100) printLogs = printLogs.slice(-100);
    await db.collection('settings').doc('logs').set({ printLogs }, { merge: true });

    res.json({
      success: tcpResult.success,
      ...(tcpResult.success
        ? { message: `測試頁 (${targetLabel}) 已處理傳送` }
        : { error: tcpResult.log }),
      ticketContent: testTicket,
      ip: livePrinterSettings.kitchen?.ip || livePrinterIp,
      tcpLog: tcpResult.log
    });
  } catch (error) {
    console.error('Error printing test page:', error);
    res.status(500).json({ error: '列印測試頁失敗' });
  }
});

// Printer Open Cash Drawer (reads target printer strictly from Firestore settings to prevent SSRF)
post('/printer/open-drawer', requireStaffAuth, async (_req, res) => {
  try {
    const systemDoc = await db.collection('settings').doc('system').get();
    const sysData = systemDoc.data() || {};
    const settings = sysData.livePrinterSettings?.bill || {};
    const connType = String(settings.connectionType || 'USB').toUpperCase();
    const printerIp = settings.ip || sysData.livePrinterIp || PRINTER_CONSTANTS.DEFAULT_IP;
    const port = settings.port || 9100;
    const rawCmdHex = settings.cashDrawerEscPosCommand || '1B700019FA';

    // Construct raw ESC/POS drawer pulse binary buffer (Default ESC p 0 25 250 -> 1B 70 00 19 FA)
    let drawerBuffer: string;
    try {
      const cleanHex = rawCmdHex.replace(/[^0-9A-Fa-f]/g, '');
      drawerBuffer = cleanHex ? Buffer.from(cleanHex, 'hex').toString('binary') : '\x1b\x70\x00\x19\xfa';
    } catch {
      drawerBuffer = '\x1b\x70\x00\x19\xfa';
    }

    // Fast-fail on Cloud Functions for local LPT/USB or private LAN IPs (<5ms instead of 4000ms TCP hang)
    const endpointLabel = connType === 'IP'
      ? `${printerIp}:${port}`
      : `${settings.usbPort || 'USB002'} (${connType})`;
    const tcpResult = (isCloudFunctionsRuntime() && (connType !== 'IP' || isPrivateLanIp(printerIp)))
      ? {
          success: false,
          log: `雲端直連失敗：雲端環境無法直接開啟本機錢箱 (${endpointLabel})，請透過本機 POS Bridge (127.0.0.1:8060) 觸發。`
        }
      : await sendToNetworkPrinter(printerIp, port, drawerBuffer);

    const logsDoc = await db.collection('settings').doc('logs').get();
    let printLogs = logsDoc.data()?.printLogs || [];
    printLogs.push({
      id: `pr-${Date.now()}-manual-drawer`,
      timestamp: new Date().toLocaleTimeString(),
      content: `========================================\n         SABAY BBQ 手動開啟收銀抽屜\n========================================\n觸發方式: 櫃檯員工手動點擊觸發\n實體埠口: ${settings.usbPort || 'USB002'} / IP: ${printerIp}:${port}\n執行日誌:\n${tcpResult.log}\n========================================`,
      orderId: 'MANUAL-TRIGGER',
      type: 'customer',
      success: tcpResult.success
    });
    if (printLogs.length > 100) printLogs = printLogs.slice(-100);
    await db.collection('settings').doc('logs').set({ printLogs }, { merge: true });

    res.json({
      success: tcpResult.success,
      log: tcpResult.log
    });
  } catch (error: any) {
    console.error('Error opening drawer:', error);
    res.status(500).json({ error: error?.message || '開啟錢箱失敗' });
  }
});

// Printer Ping Test
get('/printer/ping', async (req, res) => {
  try {
    const sysData = (await getCachedSettings()) || {};
    const ip = (req.query.ip as string) || sysData.livePrinterIp || PRINTER_CONSTANTS.DEFAULT_IP;
    const isMock = req.query.simulate === 'true' || ip.toLowerCase().includes('mock') || ip.toLowerCase().includes('simulate');

    if (isMock) {
      return res.json({
        reachable: true,
        ip,
        port: PRINTER_CONSTANTS.DEFAULT_PORT,
        simulated: true,
        timestamp: new Date().toISOString()
      });
    }

    // Fast-fail private RFC1918 / loopback LAN IPs on Cloud Functions runtime (<5ms instead of 3s TCP timeout)
    if (isPrivateLanIp(ip) && isCloudFunctionsRuntime()) {
      return res.status(200).json({
        reachable: false,
        online: false,
        status: 'offline',
        reason: 'private_lan_unreachable_from_cloud',
        message: '雲端環境無法直接連線店內區域網路出單機，請透過本機 POS Bridge 檢測。',
        ip,
        port: PRINTER_CONSTANTS.DEFAULT_PORT,
        simulated: false,
        timestamp: new Date().toISOString()
      });
    }

    // Probe hardware availability on port 9100
    const result = await probePrinterTcpReachability(ip);
    res.json(result);
  } catch (error) {
    sendErrorResponse(res, error);
  }
});

// Get Printer Settings
get('/printer/settings', async (_req, res) => {
  try {
    const sysData = (await getCachedSettings()) || {};
    const defaultSettings = {
      kitchen: {
        enabled: true,
        connectionType: 'IP',
        ip: sysData.livePrinterIp || PRINTER_CONSTANTS.DEFAULT_IP,
        port: PRINTER_CONSTANTS.DEFAULT_PORT,
        usbPort: 'USB001',
        width: '80mm',
        paperWidth: 80,
        fontSizeFactor: 1,
        autoCut: true,
        copies: 1,
        restaurantName: '沙貝燒烤',
        headerPrefix: '★★★ 廚房工作備餐單 ★★★',
        footerSuffix: '請主廚盡速配餐出餐！',
        printTelephone: '0966626408',
        printAddress: '桃園市大園區高鐵北路二段198號1樓',
        printTimeEnabled: true
      },
      bill: {
        enabled: true,
        connectionType: 'USB',
        ip: sysData.livePrinterIp || PRINTER_CONSTANTS.DEFAULT_IP,
        port: PRINTER_CONSTANTS.DEFAULT_PORT,
        usbPort: 'USB002',
        width: '58mm',
        paperWidth: 58,
        fontSizeFactor: 0.8,
        autoCut: true,
        copies: 1,
        cashDrawerEnabled: true,
        cashDrawerDriver: 'ESC_POS_RAW',
        cashDrawerOposName: 'CashDrawer1',
        cashDrawerEscPosCommand: '1B700019FA',
        restaurantName: '沙貝燒烤 SABAY BBQ',
        headerPrefix: '★★★ 顧客結帳明細單 ★★★',
        footerSuffix: '謝謝光臨，歡迎再度光臨！',
        printTelephone: '0966626408',
        printAddress: '桃園市大園區高鐵北路二段198號1樓',
        printTimeEnabled: true
      }
    };
    const mergedSettings = sysData.livePrinterSettings
      ? {
          kitchen: { ...defaultSettings.kitchen, ...(sysData.livePrinterSettings.kitchen || {}) },
          bill: { ...defaultSettings.bill, ...(sysData.livePrinterSettings.bill || {}) }
        }
      : defaultSettings;
    res.json(mergedSettings);
  } catch (error) {
    sendErrorResponse(res, error);
  }
});

}
