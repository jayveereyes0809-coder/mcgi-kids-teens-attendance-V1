export type Category = 'TEENS' | 'SENIOR' | 'JUNIOR';

export type Gathering =
  | 'PM'
  | 'WS'
  | 'TG'
  | 'COMBINE PM/WS'
  | 'SPECIAL SPBB'
  | 'SPBB DAY 1'
  | 'SPBB DAY 2'
  | 'SPBB DAY 3'
  | 'LORD SUPPER';

export type Via = 'LOKAL' | 'ZOOM' | 'APALIT';

export const APP_TITLE = 'MCGI KIDS & TEENS ATTENDANCE';

export const CATEGORIES: readonly Category[] = ['TEENS', 'SENIOR', 'JUNIOR'] as const;

export const GATHERINGS: readonly Gathering[] = [
  'PM',
  'WS',
  'TG',
  'COMBINE PM/WS',
  'SPECIAL SPBB',
  'SPBB DAY 1',
  'SPBB DAY 2',
  'SPBB DAY 3',
  'LORD SUPPER',
] as const;

export const VIAS: readonly Via[] = ['LOKAL', 'ZOOM', 'APALIT'] as const;

export interface CategoryTheme {
  headerBg: string;
  headerText: string;
  subHeaderBg: string;
  accentHex: string;
  borderHex: string;
  barClass: string;
}

export const CATEGORY_THEMES: Record<Category, CategoryTheme> = {
  TEENS: {
    headerBg: 'bg-[#DBEAFE]',
    headerText: 'text-[#1E40AF]',
    subHeaderBg: 'bg-[#EFF6FF]',
    accentHex: '#1D4ED8',
    borderHex: '#93C5FD',
    barClass: 'bg-[#1D4ED8]',
  },
  SENIOR: {
    headerBg: 'bg-[#D1FAE5]',
    headerText: 'text-[#065F46]',
    subHeaderBg: 'bg-[#ECFDF5]',
    accentHex: '#047857',
    borderHex: '#6EE7B7',
    barClass: 'bg-[#047857]',
  },
  JUNIOR: {
    headerBg: 'bg-[#FEF3C7]',
    headerText: 'text-[#92400E]',
    subHeaderBg: 'bg-[#FFFBEB]',
    accentHex: '#D97706',
    borderHex: '#FCD34D',
    barClass: 'bg-[#D97706]',
  },
};

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  fullName: string;
  age: string;
  category: Category;
  gathering: Gathering;
  via: Via;
}

export interface MasterlistMember {
  id: string;
  fullName: string;
  age: string;
  category: Category;
}

export interface SheetFileInfo {
  id: string;
  name: string;
  modifiedTime?: string;
}

export type AppView = 'encode' | 'summary' | 'preview' | 'masterlist';

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  const [, y, m, d] = match;
  const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
  if (Number.isNaN(dateObj.getTime())) return isoDate;
  return dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function createRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function buildFormattedGatheringVia(gathering: Gathering, via: Via): string {
  return `${gathering} - ${via}`;
}
