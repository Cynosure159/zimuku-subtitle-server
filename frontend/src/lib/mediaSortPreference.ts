import type { SortOption, SortOrder } from '../types/api';

export type MediaSortType = 'movie' | 'tv';

export interface MediaSortPreference {
  sortOption: SortOption;
  sortOrder: SortOrder;
}

export const DEFAULT_SORT_OPTION: SortOption = 'name';
export const DEFAULT_SORT_ORDER: SortOrder = 'asc';

const SORT_OPTIONS: readonly SortOption[] = ['name', 'year', 'created', 'status'];
const SORT_ORDERS: readonly SortOrder[] = ['asc', 'desc'];

const SORT_PREFERENCE_KEY_PREFIX = 'zimuku-media-sort';

/** 只依赖 getItem/setItem，方便单测注入 stub，也兼容被禁用的 localStorage。 */
export interface SortPreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function getMediaSortPreferenceKey(type: MediaSortType): string {
  return `${SORT_PREFERENCE_KEY_PREFIX}-${type}`;
}

export function isSortOption(value: unknown): value is SortOption {
  return typeof value === 'string' && SORT_OPTIONS.includes(value as SortOption);
}

export function isSortOrder(value: unknown): value is SortOrder {
  return typeof value === 'string' && SORT_ORDERS.includes(value as SortOrder);
}

function resolveDefaultStorage(): SortPreferenceStorage | null {
  // 访问 window.localStorage 本身在隐私模式/受限环境下也可能抛异常。
  try {
    if (typeof window === 'undefined') {
      return null;
    }

    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function getStorage(storage?: SortPreferenceStorage | null): SortPreferenceStorage | null {
  return storage === undefined ? resolveDefaultStorage() : storage;
}

function getDefaultPreference(): MediaSortPreference {
  return { sortOption: DEFAULT_SORT_OPTION, sortOrder: DEFAULT_SORT_ORDER };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * 读取指定媒体类型的排序偏好。
 * 存储缺失、JSON 损坏、字段非法或读写抛异常时统一回退默认值，绝不向上抛错。
 */
export function readMediaSortPreference(
  type: MediaSortType,
  storage?: SortPreferenceStorage | null
): MediaSortPreference {
  try {
    const rawValue = getStorage(storage)?.getItem(getMediaSortPreferenceKey(type));
    if (!rawValue) {
      return getDefaultPreference();
    }

    const parsed: unknown = JSON.parse(rawValue);
    if (!isRecord(parsed)) {
      return getDefaultPreference();
    }

    const { sortOption, sortOrder } = parsed;
    if (!isSortOption(sortOption) || !isSortOrder(sortOrder)) {
      return getDefaultPreference();
    }

    return { sortOption, sortOrder };
  } catch {
    return getDefaultPreference();
  }
}

/** 写入指定媒体类型的排序偏好；存储不可用或写入失败时静默忽略。 */
export function writeMediaSortPreference(
  type: MediaSortType,
  preference: MediaSortPreference,
  storage?: SortPreferenceStorage | null
): void {
  try {
    getStorage(storage)?.setItem(getMediaSortPreferenceKey(type), JSON.stringify(preference));
  } catch {
    // 隐私模式 / 配额限制下写入失败不应影响页面交互。
  }
}
