export interface PrintLogEntry {
  type?: 'kitchen' | 'customer' | string;
  content?: string;
  timestamp?: string;
}

export interface ExportPrintLogsCsvOptions {
  filenamePrefix?: string;
  includeTimeInFilename?: boolean;
  emptyMessage?: string;
  successMessage?: string;
}

/**
 * Generates and downloads a UTF-8 BOM CSV export of virtual thermal print history logs.
 * Shared between ManagerPrinterTab and KdsStationSummary.
 */
export function exportPrintLogsToCsv(
  printLogs: PrintLogEntry[] | null | undefined,
  options: ExportPrintLogsCsvOptions = {}
): boolean {
  const {
    filenamePrefix = 'Sabay_Manager_Print_Export',
    includeTimeInFilename = false,
    emptyMessage = '⚠️ 目前尚無任何虛擬出單記錄可供匯出！ There is no virtual print history to export.',
    successMessage,
  } = options;

  if (!printLogs || printLogs.length === 0) {
    if (emptyMessage) {
      alert(emptyMessage);
    }
    return false;
  }

  const headers = ['Index', 'Type', 'Timestamp', 'Header/Table', 'Details Summary', 'Raw Ticket Text'];

  const rows = printLogs.map((log, index) => {
    const rawContent = log.content || '';
    const cleanContent = rawContent.replace(/"/g, '""');
    const lines = rawContent.split('\n');
    let tableMark = 'N/A';

    lines.forEach((line: string) => {
      if (line.includes('桌號/標記') || line.includes('Table')) {
        const parts = line.split(':');
        tableMark = parts[1] ? parts[1].trim() : '';
      }
    });

    const itemsArr: string[] = [];
    lines.forEach((line: string) => {
      if (line.includes('[ ]') || line.trim().startsWith('•') || line.includes('x')) {
        const trimmedLine = line.replace(/\[\s*\]/g, '').trim();
        if (
          trimmedLine.length > 0 &&
          !trimmedLine.includes('======') &&
          !trimmedLine.includes('------')
        ) {
          itemsArr.push(trimmedLine);
        }
      }
    });
    const descriptionStr = itemsArr.join(' | ');

    return [
      index + 1,
      log.type === 'kitchen' ? 'KITCHEN_WORK_TICKET' : 'CUSTOMER_CHECKOUT_RECEIPT',
      log.timestamp || '',
      tableMark,
      descriptionStr ? `"${descriptionStr.replace(/"/g, '""')}"` : 'N/A',
      `"${cleanContent}"`,
    ];
  });

  const csvContent = [
    headers.join(','),
    ...rows.map((row) => row.join(',')),
  ].join('\n');

  // Force UTF-8 BOM so Excel opens Chinese text correctly
  const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10);
  const timeSuffix = includeTimeInFilename
    ? `_${now.toTimeString().slice(0, 5).replace(':', '')}`
    : '';

  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filenamePrefix}_${datePart}${timeSuffix}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  if (successMessage) {
    alert(successMessage);
  }

  return true;
}
