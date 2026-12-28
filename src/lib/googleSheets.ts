import {
  APP_TITLE,
  AttendanceRecord,
  CATEGORIES,
  Category,
  GATHERINGS,
  Gathering,
  MasterlistMember,
  SheetFileInfo,
  VIAS,
  Via,
  buildFormattedGatheringVia,
  createRecordId,
  formatDisplayDate,
  normalizeName,
} from '../types/attendance';

export class WorkspaceAuthError extends Error {
  constructor(message = 'Your Google session expired. Please sign in again.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

const SHEET_TAB_ATTENDANCE = 'ATTENDANCE';
const SHEET_TAB_MASTERLIST = 'MASTERLIST';
const SHEET_TAB_LOG = 'LOG';

const PRIORITY_KEY_PREFIX = 'mcgi_kt_priority_sheet_';

export function getSavedPrioritySheetId(userKey: string): string | null {
  try {
    return localStorage.getItem(`${PRIORITY_KEY_PREFIX}${userKey}`);
  } catch {
    return null;
  }
}

export function savePrioritySheetId(userKey: string, sheetId: string): void {
  try {
    localStorage.setItem(`${PRIORITY_KEY_PREFIX}${userKey}`, sheetId);
  } catch {
    // ignore storage quota errors
  }
}

export function clearSavedPrioritySheetId(userKey: string): void {
  try {
    localStorage.removeItem(`${PRIORITY_KEY_PREFIX}${userKey}`);
  } catch {
    // ignore
  }
}

async function apiFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new WorkspaceAuthError();
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      detail = errBody?.error?.message || detail;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(detail);
  }

  return res.json() as Promise<T>;
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  properties: { title: string };
  sheets: Array<{
    properties: {
      sheetId: number;
      title: string;
      index: number;
      gridProperties?: {
        rowCount?: number;
        columnCount?: number;
      };
    };
  }>;
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

export async function findExistingAttendanceSheets(
  accessToken: string
): Promise<SheetFileInfo[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and name contains 'MCGI KIDS & TEENS ATTENDANCE'"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime)');
  const data = await apiFetch<{ files?: SheetFileInfo[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=20`,
    accessToken
  );
  return data.files ?? [];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  return apiFetch<SpreadsheetMetadata>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title,index,gridProperties(rowCount,columnCount))`,
    accessToken
  );
}

export async function createAttendanceSpreadsheet(
  accessToken: string,
  customTitle?: string,
  initialMasterlist: MasterlistMember[] = []
): Promise<SheetFileInfo> {
  const title = (customTitle?.trim() || APP_TITLE).slice(0, 120);
  const created = await apiFetch<SpreadsheetMetadata>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title },
        sheets: [
          {
            properties: {
              title: SHEET_TAB_ATTENDANCE,
              index: 0,
              gridProperties: {
                rowCount: 250,
                columnCount: 5,
                hideGridlines: true,
              },
            },
          },
          {
            properties: {
              title: SHEET_TAB_MASTERLIST,
              index: 1,
              gridProperties: {
                rowCount: 250,
                columnCount: 4,
                hideGridlines: true,
              },
            },
          },
          {
            properties: {
              title: SHEET_TAB_LOG,
              index: 2,
              gridProperties: {
                rowCount: 500,
                columnCount: 8,
                frozenRowCount: 1,
              },
            },
          },
        ],
      }),
    }
  );

  // Write initial headers (and carry over saved Masterlist if provided).
  await syncSpreadsheetData(accessToken, created.spreadsheetId, {
    attendanceDate: new Date().toISOString().slice(0, 10),
    records: [],
    masterlist: initialMasterlist,
    metadata: created,
    skipMasterlistMerge: true,
  });

  return {
    id: created.spreadsheetId,
    name: created.properties.title,
    modifiedTime: new Date().toISOString(),
  };
}

function isCategory(val: string): val is Category {
  return (CATEGORIES as readonly string[]).includes(val.trim().toUpperCase());
}

function isGathering(val: string): val is Gathering {
  return (GATHERINGS as readonly string[]).includes(val.trim().toUpperCase());
}

function isVia(val: string): val is Via {
  return (VIAS as readonly string[]).includes(val.trim().toUpperCase());
}

async function ensureRequiredTabs(
  accessToken: string,
  spreadsheetId: string,
  metadata: SpreadsheetMetadata
): Promise<SpreadsheetMetadata> {
  const existingTitles = new Set(metadata.sheets.map((s) => s.properties.title));
  const addRequests: Array<Record<string, unknown>> = [];

  if (!existingTitles.has(SHEET_TAB_ATTENDANCE)) {
    addRequests.push({
      addSheet: {
        properties: {
          title: SHEET_TAB_ATTENDANCE,
          index: 0,
          gridProperties: { rowCount: 250, columnCount: 5, hideGridlines: true },
        },
      },
    });
  }
  if (!existingTitles.has(SHEET_TAB_MASTERLIST)) {
    addRequests.push({
      addSheet: {
        properties: {
          title: SHEET_TAB_MASTERLIST,
          index: 1,
          gridProperties: { rowCount: 250, columnCount: 4, hideGridlines: true },
        },
      },
    });
  }
  if (!existingTitles.has(SHEET_TAB_LOG)) {
    addRequests.push({
      addSheet: {
        properties: {
          title: SHEET_TAB_LOG,
          index: 2,
          gridProperties: { rowCount: 500, columnCount: 8, frozenRowCount: 1 },
        },
      },
    });
  }

  if (addRequests.length === 0) return metadata;

  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests: addRequests }),
    }
  );

  return getSpreadsheetMetadata(accessToken, spreadsheetId);
}

function parseCategoryHeading(val: string): Category | null {
  const cleaned = val
    .replace(/\u00A0/g, ' ')
    .trim()
    .toUpperCase();
  if (isCategory(cleaned)) return cleaned;
  // Also tolerate headings like "TEENS:", "TEENS (12)", "SENIOR - 5"
  for (const cat of CATEGORIES) {
    if (
      cleaned.startsWith(`${cat}:`) ||
      cleaned.startsWith(`${cat} (`) ||
      cleaned.startsWith(`${cat} -`) ||
      cleaned.startsWith(`${cat}–`)
    ) {
      return cat;
    }
  }
  return null;
}

function parseMasterlistRows(masterRows: string[][]): MasterlistMember[] {
  const byName = new Map<string, MasterlistMember>();
  let activeCategory: Category | null = null;

  for (const row of masterRows) {
    const colA = String(row?.[0] ?? '')
      .replace(/\u00A0/g, ' ')
      .trim();
    const colB = String(row?.[1] ?? '')
      .replace(/\u00A0/g, ' ')
      .trim();
    if (!colA) continue;
    const upperA = colA.toUpperCase();
    const upperB = colB.toUpperCase();

    if (upperA === 'MASTERLIST') continue;

    const headingCat = parseCategoryHeading(colA);
    if (headingCat) {
      activeCategory = headingCat;
      continue;
    }

    if (
      (upperA === 'NAME' || upperA === 'FULL NAME') &&
      (upperB === 'AGE' || upperB === '')
    ) {
      continue;
    }
    if (
      upperA === '(NO MEMBERS ENCODED YET)' ||
      upperA === '(EMPTY)'
    ) {
      continue;
    }

    if (activeCategory) {
      const normalized = normalizeName(colA);
      if (!normalized) continue;
      if (!byName.has(normalized)) {
        byName.set(normalized, {
          id: createRecordId(),
          fullName: normalized,
          age: colB,
          category: activeCategory,
        });
      }
    }
  }

  return Array.from(byName.values());
}

async function readMasterlistFromSheet(
  accessToken: string,
  spreadsheetId: string
): Promise<{ members: MasterlistMember[]; rowCount: number }> {
  const range = encodeURIComponent(`'${SHEET_TAB_MASTERLIST}'!A1:B20000`);
  const res = await apiFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}`,
    accessToken
  );
  const rows = res.values ?? [];
  return {
    members: parseMasterlistRows(rows),
    rowCount: rows.length,
  };
}

export async function loadSpreadsheetData(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  title: string;
  records: AttendanceRecord[];
  masterlist: MasterlistMember[];
}> {
  const metadata = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existingTitles = new Set(metadata.sheets.map((s) => s.properties.title));

  const ranges: string[] = [];
  if (existingTitles.has(SHEET_TAB_LOG)) {
    ranges.push(`'${SHEET_TAB_LOG}'!A1:G20000`);
  }
  if (existingTitles.has(SHEET_TAB_MASTERLIST)) {
    ranges.push(`'${SHEET_TAB_MASTERLIST}'!A1:B20000`);
  }

  if (ranges.length === 0) {
    return { title: metadata.properties.title, records: [], masterlist: [] };
  }

  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const res = await apiFetch<{
    valueRanges?: Array<{ range: string; values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${query}`,
    accessToken
  );

  const valueRanges = res.valueRanges ?? [];
  const logRange = valueRanges.find((vr) =>
    vr.range.toUpperCase().includes(SHEET_TAB_LOG)
  );
  const masterRange = valueRanges.find((vr) =>
    vr.range.toUpperCase().includes(SHEET_TAB_MASTERLIST)
  );

  const records: AttendanceRecord[] = [];
  const logRows = logRange?.values ?? [];
  for (let i = 1; i < logRows.length; i++) {
    const row = logRows[i];
    if (!row || !row[2]) continue;
    const rawCat = String(row[4] ?? '').trim().toUpperCase();
    const rawGath = String(row[5] ?? '').trim().toUpperCase();
    const rawVia = String(row[6] ?? '').trim().toUpperCase();
    records.push({
      id: String(row[0] || createRecordId()),
      date: String(row[1] || '').trim(),
      fullName: normalizeName(String(row[2] || '')),
      age: String(row[3] ?? '').trim(),
      category: isCategory(rawCat) ? rawCat : 'TEENS',
      gathering: isGathering(rawGath) ? rawGath : 'PM',
      via: isVia(rawVia) ? rawVia : 'LOKAL',
    });
  }

  const masterlist = parseMasterlistRows(masterRange?.values ?? []);

  return {
    title: metadata.properties.title,
    records,
    masterlist,
  };
}

interface ColorRGB {
  red: number;
  green: number;
  blue: number;
}

const NAVY: ColorRGB = { red: 0.082, green: 0.231, blue: 0.439 }; // #153B70
const GOLD: ColorRGB = { red: 0.898, green: 0.663, blue: 0.11 }; // #E5A91C
const WHITE: ColorRGB = { red: 1, green: 1, blue: 1 };
const INK: ColorRGB = { red: 0.059, green: 0.09, blue: 0.165 }; // #0F172A
const MUTED: ColorRGB = { red: 0.392, green: 0.455, blue: 0.545 }; // #64748B
const BORDER_DARK: ColorRGB = { red: 0.278, green: 0.333, blue: 0.412 }; // #475569
const BORDER_LIGHT: ColorRGB = { red: 0.796, green: 0.835, blue: 0.882 }; // #CBD5E1

const CATEGORY_SHEET_COLORS: Record<
  Category,
  { headerBg: ColorRGB; headerText: ColorRGB; subBg: ColorRGB }
> = {
  TEENS: {
    headerBg: { red: 0.859, green: 0.918, blue: 0.996 }, // #DBEAFE
    headerText: { red: 0.118, green: 0.251, blue: 0.686 }, // #1E40AF
    subBg: { red: 0.937, green: 0.965, blue: 1 }, // #EFF6FF
  },
  SENIOR: {
    headerBg: { red: 0.82, green: 0.98, blue: 0.898 }, // #D1FAE5
    headerText: { red: 0.024, green: 0.373, blue: 0.275 }, // #065F46
    subBg: { red: 0.925, green: 0.992, blue: 0.961 }, // #ECFDF5
  },
  JUNIOR: {
    headerBg: { red: 0.996, green: 0.953, blue: 0.78 }, // #FEF3C7
    headerText: { red: 0.573, green: 0.251, blue: 0.055 }, // #92400E
    subBg: { red: 1, green: 0.984, blue: 0.922 }, // #FFFBEB
  },
};

const SOLID_LIGHT = { style: 'SOLID', width: 1, color: BORDER_LIGHT };
const SOLID_DARK = { style: 'SOLID', width: 1, color: BORDER_DARK };
const SOLID_GOLD_THICK = { style: 'SOLID_MEDIUM', width: 2, color: GOLD };
const NONE_BORDER = { style: 'NONE' };

export async function syncSpreadsheetData(
  accessToken: string,
  spreadsheetId: string,
  params: {
    attendanceDate: string;
    records: AttendanceRecord[];
    masterlist: MasterlistMember[];
    deletedMasterlistNames?: string[];
    skipMasterlistMerge?: boolean;
    metadata?: SpreadsheetMetadata;
  }
): Promise<{ masterlist: MasterlistMember[]; preservedCount: number }> {
  let metadata =
    params.metadata ?? (await getSpreadsheetMetadata(accessToken, spreadsheetId));
  metadata = await ensureRequiredTabs(accessToken, spreadsheetId, metadata);

  const attendanceSheet = metadata.sheets.find(
    (s) => s.properties.title === SHEET_TAB_ATTENDANCE
  )!;
  const masterSheet = metadata.sheets.find(
    (s) => s.properties.title === SHEET_TAB_MASTERLIST
  )!;
  const logSheet = metadata.sheets.find(
    (s) => s.properties.title === SHEET_TAB_LOG
  )!;

  const attendanceSheetId = attendanceSheet.properties.sheetId;
  const masterSheetId = masterSheet.properties.sheetId;
  const logSheetId = logSheet.properties.sheetId;

  const currentAttendanceRowCount =
    attendanceSheet.properties.gridProperties?.rowCount ?? 250;
  const currentMasterRowCount =
    masterSheet.properties.gridProperties?.rowCount ?? 250;

  // Never overwrite existing saved MASTERLIST rows in Google Sheets unless
  // the user explicitly deleted or renamed them in the app.
  let effectiveMasterlist: MasterlistMember[] = params.masterlist;
  let preservedCount = 0;

  if (!params.skipMasterlistMerge) {
    const deletedSet = new Set(
      (params.deletedMasterlistNames ?? [])
        .map((n) => normalizeName(n))
        .filter(Boolean)
    );
    const localByName = new Map<string, MasterlistMember>();
    for (const member of params.masterlist) {
      const norm = normalizeName(member.fullName);
      if (!norm) continue;
      localByName.set(norm, { ...member, fullName: norm });
    }

    const existing = await readMasterlistFromSheet(accessToken, spreadsheetId);
    const mergedMap = new Map<string, MasterlistMember>();

    for (const sheetMember of existing.members) {
      const norm = normalizeName(sheetMember.fullName);
      if (!norm || deletedSet.has(norm)) continue;
      mergedMap.set(norm, sheetMember);
      if (!localByName.has(norm)) {
        preservedCount += 1;
      }
    }

    // Local additions/edits take precedence over the older Sheet copy.
    for (const [norm, localMember] of localByName.entries()) {
      mergedMap.set(norm, localMember);
    }

    effectiveMasterlist = Array.from(mergedMap.values());
  }

  const dateLabel = formatDisplayDate(params.attendanceDate);
  const dateRecords = params.records.filter(
    (r) => r.date === params.attendanceDate
  );

  // -----------------------------------------------------------------
  // BUILD ATTENDANCE TAB (Exact user-requested layout)
  // TEENS            DATE
  // FULL NAME | GATHERING   (B:C merged HEAD ONLY)
  // PRINCESS  | PM - ZOOM   (no merge in data rows; clean outer box)
  // [blank spacer rows between categories]
  // -----------------------------------------------------------------
  const attendanceValues: Array<Array<string | number>> = [];
  const attendanceFormats: Array<Record<string, unknown>> = [];

  // Unmerge & reset existing area cleanly before rewriting.
  attendanceFormats.push(
    {
      unmergeCells: {
        range: {
          sheetId: attendanceSheetId,
          startRowIndex: 0,
          endRowIndex: Math.max(currentAttendanceRowCount, 250),
          startColumnIndex: 0,
          endColumnIndex: 5,
        },
      },
    },
    {
      updateCells: {
        range: {
          sheetId: attendanceSheetId,
          startRowIndex: 0,
          endRowIndex: Math.max(currentAttendanceRowCount, 250),
          startColumnIndex: 0,
          endColumnIndex: 5,
        },
        fields: 'userEnteredFormat,userEnteredValue',
      },
    },
    // Set clean printable column widths
    {
      updateDimensionProperties: {
        range: {
          sheetId: attendanceSheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: 280 },
        fields: 'pixelSize',
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId: attendanceSheetId,
          dimension: 'COLUMNS',
          startIndex: 1,
          endIndex: 2,
        },
        properties: { pixelSize: 165 },
        fields: 'pixelSize',
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId: attendanceSheetId,
          dimension: 'COLUMNS',
          startIndex: 2,
          endIndex: 3,
        },
        properties: { pixelSize: 125 },
        fields: 'pixelSize',
      },
    }
  );

  // Row 0: Title Banner (A1:C1)
  attendanceValues.push([APP_TITLE, '', '']);
  attendanceFormats.push(
    {
      mergeCells: {
        range: {
          sheetId: attendanceSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 3,
        },
        mergeType: 'MERGE_ALL',
      },
    },
    {
      repeatCell: {
        range: {
          sheetId: attendanceSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 3,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: NAVY,
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            textFormat: {
              fontFamily: 'Arial',
              fontSize: 13,
              bold: true,
              foregroundColor: WHITE,
            },
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
      },
    },
    {
      updateBorders: {
        range: {
          sheetId: attendanceSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 3,
        },
        top: SOLID_DARK,
        left: SOLID_DARK,
        right: SOLID_DARK,
        bottom: SOLID_GOLD_THICK,
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId: attendanceSheetId,
          dimension: 'ROWS',
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: 40 },
        fields: 'pixelSize',
      },
    }
  );

  // Row 1: Spacer row
  attendanceValues.push(['', '', '']);
  attendanceFormats.push({
    updateDimensionProperties: {
      range: {
        sheetId: attendanceSheetId,
        dimension: 'ROWS',
        startIndex: 1,
        endIndex: 2,
      },
      properties: { pixelSize: 16 },
      fields: 'pixelSize',
    },
  });

  CATEGORIES.forEach((category, catIdx) => {
    const rows = dateRecords.filter((r) => r.category === category);
    const catHeaderRow = attendanceValues.length;
    const palette = CATEGORY_SHEET_COLORS[category];

    // Line 1: CATEGORY | (blank) | DATE
    attendanceValues.push([category, '', dateLabel]);
    attendanceFormats.push(
      {
        repeatCell: {
          range: {
            sheetId: attendanceSheetId,
            startRowIndex: catHeaderRow,
            endRowIndex: catHeaderRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 3,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: palette.headerBg,
              verticalAlignment: 'MIDDLE',
              padding: { top: 4, bottom: 4, left: 8, right: 8 },
              textFormat: {
                fontFamily: 'Arial',
                fontSize: 11,
                bold: true,
                foregroundColor: palette.headerText,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,verticalAlignment,padding,textFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: attendanceSheetId,
            startRowIndex: catHeaderRow,
            endRowIndex: catHeaderRow + 1,
            startColumnIndex: 2,
            endColumnIndex: 3,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'RIGHT',
              textFormat: {
                fontFamily: 'Arial',
                fontSize: 10,
                bold: true,
                foregroundColor: INK,
              },
            },
          },
          fields: 'userEnteredFormat(horizontalAlignment,textFormat)',
        },
      },
      {
        updateBorders: {
          range: {
            sheetId: attendanceSheetId,
            startRowIndex: catHeaderRow,
            endRowIndex: catHeaderRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 3,
          },
          top: SOLID_DARK,
          left: SOLID_DARK,
          right: SOLID_DARK,
          bottom: SOLID_LIGHT,
          innerVertical: NONE_BORDER,
        },
      },
      {
        updateDimensionProperties: {
          range: {
            sheetId: attendanceSheetId,
            dimension: 'ROWS',
            startIndex: catHeaderRow,
            endIndex: catHeaderRow + 1,
          },
          properties: { pixelSize: 30 },
          fields: 'pixelSize',
        },
      }
    );

    // Line 2: FULL NAME | GATHERING (B:C MERGED HEAD ONLY!)
    const colHeaderRow = attendanceValues.length;
    attendanceValues.push(['FULL NAME', 'GATHERING', '']);
    attendanceFormats.push(
      {
        mergeCells: {
          range: {
            sheetId: attendanceSheetId,
            startRowIndex: colHeaderRow,
            endRowIndex: colHeaderRow + 1,
            startColumnIndex: 1,
            endColumnIndex: 3,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: attendanceSheetId,
            startRowIndex: colHeaderRow,
            endRowIndex: colHeaderRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 3,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: palette.subBg,
              verticalAlignment: 'MIDDLE',
              horizontalAlignment: 'LEFT',
              padding: { top: 4, bottom: 4, left: 8, right: 8 },
              textFormat: {
                fontFamily: 'Arial',
                fontSize: 10,
                bold: true,
                foregroundColor: INK,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,verticalAlignment,horizontalAlignment,padding,textFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: attendanceSheetId,
            startRowIndex: colHeaderRow,
            endRowIndex: colHeaderRow + 1,
            startColumnIndex: 1,
            endColumnIndex: 3,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'CENTER',
            },
          },
          fields: 'userEnteredFormat.horizontalAlignment',
        },
      },
      {
        updateBorders: {
          range: {
            sheetId: attendanceSheetId,
            startRowIndex: colHeaderRow,
            endRowIndex: colHeaderRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 3,
          },
          top: SOLID_LIGHT,
          bottom: SOLID_DARK,
          left: SOLID_DARK,
          right: SOLID_DARK,
          innerVertical: SOLID_LIGHT,
        },
      },
      {
        updateDimensionProperties: {
          range: {
            sheetId: attendanceSheetId,
            dimension: 'ROWS',
            startIndex: colHeaderRow,
            endIndex: colHeaderRow + 1,
          },
          properties: { pixelSize: 28 },
          fields: 'pixelSize',
        },
      }
    );

    const dataStartRow = attendanceValues.length;
    if (rows.length === 0) {
      attendanceValues.push(['', '', '']);
      attendanceFormats.push(
        {
          repeatCell: {
            range: {
              sheetId: attendanceSheetId,
              startRowIndex: dataStartRow,
              endRowIndex: dataStartRow + 1,
              startColumnIndex: 0,
              endColumnIndex: 3,
            },
            cell: {
              userEnteredFormat: {
                verticalAlignment: 'MIDDLE',
                textFormat: {
                  fontFamily: 'Arial',
                  fontSize: 10,
                  italic: true,
                  foregroundColor: MUTED,
                },
              },
            },
            fields: 'userEnteredFormat(verticalAlignment,textFormat)',
          },
        },
        {
          updateBorders: {
            range: {
              sheetId: attendanceSheetId,
              startRowIndex: dataStartRow,
              endRowIndex: dataStartRow + 1,
              startColumnIndex: 0,
              endColumnIndex: 3,
            },
            top: SOLID_LIGHT,
            bottom: SOLID_DARK,
            left: SOLID_DARK,
            right: SOLID_DARK,
            innerVertical: SOLID_LIGHT,
          },
        },
        {
          updateBorders: {
            range: {
              sheetId: attendanceSheetId,
              startRowIndex: dataStartRow,
              endRowIndex: dataStartRow + 1,
              startColumnIndex: 1,
              endColumnIndex: 3,
            },
            innerVertical: NONE_BORDER,
          },
        },
        {
          updateDimensionProperties: {
            range: {
              sheetId: attendanceSheetId,
              dimension: 'ROWS',
              startIndex: dataStartRow,
              endIndex: dataStartRow + 1,
            },
            properties: { pixelSize: 26 },
            fields: 'pixelSize',
          },
        }
      );
    } else {
      rows.forEach((rec) => {
        attendanceValues.push([
          rec.fullName,
          buildFormattedGatheringVia(rec.gathering, rec.via),
          '',
        ]);
      });
      const dataEndRow = attendanceValues.length;
      attendanceFormats.push(
        {
          repeatCell: {
            range: {
              sheetId: attendanceSheetId,
              startRowIndex: dataStartRow,
              endRowIndex: dataEndRow,
              startColumnIndex: 0,
              endColumnIndex: 3,
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: WHITE,
                verticalAlignment: 'MIDDLE',
                horizontalAlignment: 'LEFT',
                padding: { top: 3, bottom: 3, left: 8, right: 8 },
                textFormat: {
                  fontFamily: 'Arial',
                  fontSize: 10,
                  foregroundColor: INK,
                },
              },
            },
            fields:
              'userEnteredFormat(backgroundColor,verticalAlignment,horizontalAlignment,padding,textFormat)',
          },
        },
        {
          updateBorders: {
            range: {
              sheetId: attendanceSheetId,
              startRowIndex: dataStartRow,
              endRowIndex: dataEndRow,
              startColumnIndex: 0,
              endColumnIndex: 3,
            },
            top: SOLID_LIGHT,
            bottom: SOLID_DARK,
            left: SOLID_DARK,
            right: SOLID_DARK,
            innerHorizontal: SOLID_LIGHT,
            innerVertical: SOLID_LIGHT,
          },
        },
        // Keep B & C visually open so "PM - ZOOM" overflows smoothly without a divider line.
        {
          updateBorders: {
            range: {
              sheetId: attendanceSheetId,
              startRowIndex: dataStartRow,
              endRowIndex: dataEndRow,
              startColumnIndex: 1,
              endColumnIndex: 3,
            },
            innerVertical: NONE_BORDER,
          },
        },
        {
          updateDimensionProperties: {
            range: {
              sheetId: attendanceSheetId,
              dimension: 'ROWS',
              startIndex: dataStartRow,
              endIndex: dataEndRow,
            },
            properties: { pixelSize: 26 },
            fields: 'pixelSize',
          },
        }
      );
    }

    // Generous spacing between categories (2 blank spacer rows)
    if (catIdx < CATEGORIES.length - 1) {
      const spStart = attendanceValues.length;
      attendanceValues.push(['', '', '']);
      attendanceValues.push(['', '', '']);
      attendanceFormats.push({
        updateDimensionProperties: {
          range: {
            sheetId: attendanceSheetId,
            dimension: 'ROWS',
            startIndex: spStart,
            endIndex: spStart + 2,
          },
          properties: { pixelSize: 14 },
          fields: 'pixelSize',
        },
      });
    }
  });

  // Footer total line for clarity
  const footStart = attendanceValues.length;
  attendanceValues.push(['', '', '']);
  attendanceValues.push([
    `TOTAL ATTENDANCE: ${dateRecords.length}`,
    `TEENS: ${dateRecords.filter((r) => r.category === 'TEENS').length}  ·  SENIOR: ${
      dateRecords.filter((r) => r.category === 'SENIOR').length
    }  ·  JUNIOR: ${dateRecords.filter((r) => r.category === 'JUNIOR').length}`,
    '',
  ]);
  attendanceFormats.push({
    repeatCell: {
      range: {
        sheetId: attendanceSheetId,
        startRowIndex: footStart + 1,
        endRowIndex: footStart + 2,
        startColumnIndex: 0,
        endColumnIndex: 3,
      },
      cell: {
        userEnteredFormat: {
          verticalAlignment: 'MIDDLE',
          padding: { top: 4, bottom: 4, left: 4, right: 4 },
          textFormat: {
            fontFamily: 'Arial',
            fontSize: 9,
            bold: true,
            foregroundColor: MUTED,
          },
        },
      },
      fields: 'userEnteredFormat(verticalAlignment,padding,textFormat)',
    },
  });

  // -----------------------------------------------------------------
  // BUILD MASTERLIST TAB (Exact user-requested layout)
  // MASTERLIST
  // TEENS
  // NAME | AGE
  // [space]
  // SENIOR
  // NAME | AGE
  // [space]
  // JUNIOR
  // NAME | AGE
  // -----------------------------------------------------------------
  const masterClearRows = Math.max(currentMasterRowCount, 250);
  const masterValues: Array<Array<string | number>> = [];
  const masterFormats: Array<Record<string, unknown>> = [
    {
      unmergeCells: {
        range: {
          sheetId: masterSheetId,
          startRowIndex: 0,
          endRowIndex: masterClearRows,
          startColumnIndex: 0,
          endColumnIndex: 4,
        },
      },
    },
    {
      updateCells: {
        range: {
          sheetId: masterSheetId,
          startRowIndex: 0,
          endRowIndex: masterClearRows,
          startColumnIndex: 0,
          endColumnIndex: 4,
        },
        fields: 'userEnteredFormat,userEnteredValue',
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId: masterSheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: 320 },
        fields: 'pixelSize',
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId: masterSheetId,
          dimension: 'COLUMNS',
          startIndex: 1,
          endIndex: 2,
        },
        properties: { pixelSize: 100 },
        fields: 'pixelSize',
      },
    },
  ];

  // Row 0: MASTERLIST title
  masterValues.push(['MASTERLIST', '']);
  masterFormats.push(
    {
      mergeCells: {
        range: {
          sheetId: masterSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 2,
        },
        mergeType: 'MERGE_ALL',
      },
    },
    {
      repeatCell: {
        range: {
          sheetId: masterSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 2,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: NAVY,
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            textFormat: {
              fontFamily: 'Arial',
              fontSize: 13,
              bold: true,
              foregroundColor: WHITE,
            },
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
      },
    },
    {
      updateBorders: {
        range: {
          sheetId: masterSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 2,
        },
        top: SOLID_DARK,
        left: SOLID_DARK,
        right: SOLID_DARK,
        bottom: SOLID_GOLD_THICK,
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId: masterSheetId,
          dimension: 'ROWS',
          startIndex: 0,
          endIndex: 1,
        },
        properties: { pixelSize: 40 },
        fields: 'pixelSize',
      },
    }
  );
  masterValues.push(['', '']);

  CATEGORIES.forEach((category, catIdx) => {
    const members = effectiveMasterlist
      .filter((m) => m.category === category)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    const palette = CATEGORY_SHEET_COLORS[category];

    const catRow = masterValues.length;
    masterValues.push([category, '']);
    masterFormats.push(
      {
        mergeCells: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: catRow,
            endRowIndex: catRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 2,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: catRow,
            endRowIndex: catRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: palette.headerBg,
              verticalAlignment: 'MIDDLE',
              padding: { top: 4, bottom: 4, left: 8, right: 8 },
              textFormat: {
                fontFamily: 'Arial',
                fontSize: 11,
                bold: true,
                foregroundColor: palette.headerText,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,verticalAlignment,padding,textFormat)',
        },
      },
      {
        updateBorders: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: catRow,
            endRowIndex: catRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 2,
          },
          top: SOLID_DARK,
          bottom: SOLID_LIGHT,
          left: SOLID_DARK,
          right: SOLID_DARK,
        },
      },
      {
        updateDimensionProperties: {
          range: {
            sheetId: masterSheetId,
            dimension: 'ROWS',
            startIndex: catRow,
            endIndex: catRow + 1,
          },
          properties: { pixelSize: 28 },
          fields: 'pixelSize',
        },
      }
    );

    const subRow = masterValues.length;
    masterValues.push(['NAME', 'AGE']);
    masterFormats.push(
      {
        repeatCell: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: subRow,
            endRowIndex: subRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: palette.subBg,
              verticalAlignment: 'MIDDLE',
              padding: { top: 4, bottom: 4, left: 8, right: 8 },
              textFormat: {
                fontFamily: 'Arial',
                fontSize: 10,
                bold: true,
                foregroundColor: INK,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,verticalAlignment,padding,textFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: subRow,
            endRowIndex: subRow + 1,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: { horizontalAlignment: 'CENTER' },
          },
          fields: 'userEnteredFormat.horizontalAlignment',
        },
      },
      {
        updateBorders: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: subRow,
            endRowIndex: subRow + 1,
            startColumnIndex: 0,
            endColumnIndex: 2,
          },
          top: SOLID_LIGHT,
          bottom: SOLID_DARK,
          left: SOLID_DARK,
          right: SOLID_DARK,
          innerVertical: SOLID_LIGHT,
        },
      }
    );

    const dataStart = masterValues.length;
    if (members.length === 0) {
      masterValues.push(['', '']);
    } else {
      members.forEach((m) => {
        const parsedAge = m.age.trim() !== '' && !Number.isNaN(Number(m.age)) ? Number(m.age) : m.age;
        masterValues.push([m.fullName, parsedAge]);
      });
    }
    const dataEnd = masterValues.length;
    masterFormats.push(
      {
        repeatCell: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: dataStart,
            endRowIndex: dataEnd,
            startColumnIndex: 0,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: WHITE,
              verticalAlignment: 'MIDDLE',
              padding: { top: 3, bottom: 3, left: 8, right: 8 },
              textFormat: {
                fontFamily: 'Arial',
                fontSize: 10,
                foregroundColor: INK,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,verticalAlignment,padding,textFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: dataStart,
            endRowIndex: dataEnd,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: { horizontalAlignment: 'CENTER' },
          },
          fields: 'userEnteredFormat.horizontalAlignment',
        },
      },
      {
        updateBorders: {
          range: {
            sheetId: masterSheetId,
            startRowIndex: dataStart,
            endRowIndex: dataEnd,
            startColumnIndex: 0,
            endColumnIndex: 2,
          },
          top: SOLID_LIGHT,
          bottom: SOLID_DARK,
          left: SOLID_DARK,
          right: SOLID_DARK,
          innerHorizontal: SOLID_LIGHT,
          innerVertical: SOLID_LIGHT,
        },
      }
    );

    if (catIdx < CATEGORIES.length - 1) {
      const spStart = masterValues.length;
      masterValues.push(['', '']);
      masterValues.push(['', '']);
      masterFormats.push({
        updateDimensionProperties: {
          range: {
            sheetId: masterSheetId,
            dimension: 'ROWS',
            startIndex: spStart,
            endIndex: spStart + 2,
          },
          properties: { pixelSize: 14 },
          fields: 'pixelSize',
        },
      });
    }
  });

  // -----------------------------------------------------------------
  // BUILD LOG TAB (All encoded records across dates)
  // -----------------------------------------------------------------
  const logValues: Array<Array<string | number>> = [
    ['ID', 'DATE', 'FULL NAME', 'AGE', 'CATEGORY', 'GATHERING', 'VIA'],
    ...params.records
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || a.category.localeCompare(b.category) || a.fullName.localeCompare(b.fullName))
      .map((r) => [r.id, r.date, r.fullName, r.age, r.category, r.gathering, r.via]),
  ];

  const logFormats: Array<Record<string, unknown>> = [
    {
      updateCells: {
        range: {
          sheetId: logSheetId,
          startRowIndex: 0,
          endRowIndex: Math.max(logValues.length + 20, 100),
          startColumnIndex: 0,
          endColumnIndex: 7,
        },
        fields: 'userEnteredValue',
      },
    },
    {
      repeatCell: {
        range: {
          sheetId: logSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: 7,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: CATEGORY_SHEET_COLORS.TEENS.headerBg,
            textFormat: { bold: true, foregroundColor: NAVY, fontSize: 10 },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    },
  ];

  // Ensure sheets have enough rows before batchUpdate
  const maxAttendanceRows = Math.max(attendanceValues.length + 20, 250);
  const maxMasterRows = Math.max(masterValues.length + 20, 250);
  const maxLogRows = Math.max(logValues.length + 50, 500);

  const dimensionSafety = [
    {
      updateSheetProperties: {
        properties: {
          sheetId: attendanceSheetId,
          gridProperties: { rowCount: maxAttendanceRows, columnCount: 5, hideGridlines: true },
        },
        fields: 'gridProperties(rowCount,columnCount,hideGridlines)',
      },
    },
    {
      updateSheetProperties: {
        properties: {
          sheetId: masterSheetId,
          gridProperties: { rowCount: maxMasterRows, columnCount: 4, hideGridlines: true },
        },
        fields: 'gridProperties(rowCount,columnCount,hideGridlines)',
      },
    },
    {
      updateSheetProperties: {
        properties: {
          sheetId: logSheetId,
          gridProperties: { rowCount: maxLogRows, columnCount: 8, frozenRowCount: 1 },
        },
        fields: 'gridProperties(rowCount,columnCount,frozenRowCount)',
      },
    },
  ];

  // 1) Apply formatting & clearing first
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [...dimensionSafety, ...attendanceFormats, ...masterFormats, ...logFormats],
      }),
    }
  );

  // 2) Write values cleanly
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `'${SHEET_TAB_ATTENDANCE}'!A1`,
            values: attendanceValues,
          },
          {
            range: `'${SHEET_TAB_MASTERLIST}'!A1`,
            values: masterValues,
          },
          {
            range: `'${SHEET_TAB_LOG}'!A1`,
            values: logValues,
          },
        ],
      }),
    }
  );

  return {
    masterlist: effectiveMasterlist,
    preservedCount,
  };
}

export function buildMessengerSummaryText(
  dateISO: string,
  records: AttendanceRecord[]
): string {
  const dateRecords = records.filter((r) => r.date === dateISO);
  const lines: string[] = [
    APP_TITLE,
    `DATE: ${formatDisplayDate(dateISO)}`,
    '',
  ];

  CATEGORIES.forEach((cat) => {
    const group = dateRecords.filter((r) => r.category === cat);
    lines.push(`${cat} (${group.length})`);
    if (group.length === 0) {
      lines.push('- None');
    } else {
      group.forEach((r, idx) => {
        lines.push(`${idx + 1}. ${r.fullName} | ${buildFormattedGatheringVia(r.gathering, r.via)}`);
      });
    }
    lines.push('');
  });

  lines.push(`TOTAL: ${dateRecords.length}`);
  return lines.join('\n').trim();
}

export function buildAttendanceCsv(
  dateISO: string,
  records: AttendanceRecord[]
): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows: string[] = [];
  const dateLabel = formatDisplayDate(dateISO);
  const dateRecords = records.filter((r) => r.date === dateISO);

  CATEGORIES.forEach((cat, idx) => {
    rows.push(`${esc(cat)},,${esc(dateLabel)}`);
    rows.push(`${esc('FULL NAME')},${esc('GATHERING')},`);
    const group = dateRecords.filter((r) => r.category === cat);
    if (group.length === 0) {
      rows.push(',,');
    } else {
      group.forEach((r) => {
        rows.push(
          `${esc(r.fullName)},${esc(buildFormattedGatheringVia(r.gathering, r.via))},`
        );
      });
    }
    if (idx < CATEGORIES.length - 1) {
      rows.push(',,');
    }
  });

  return rows.join('\n');
}
