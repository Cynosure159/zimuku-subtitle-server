import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SORT_OPTION,
  DEFAULT_SORT_ORDER,
  getMediaSortPreferenceKey,
  isSortOption,
  isSortOrder,
  readMediaSortPreference,
  writeMediaSortPreference,
  type SortPreferenceStorage,
} from './mediaSortPreference';

function createMemoryStorage(initial: Record<string, string> = {}): SortPreferenceStorage {
  const values = new Map(Object.entries(initial));

  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function createThrowingStorage(): SortPreferenceStorage {
  return {
    getItem: () => {
      throw new Error('storage unavailable');
    },
    setItem: () => {
      throw new Error('quota exceeded');
    },
  };
}

describe('mediaSortPreference', () => {
  it('无本地缓存时返回默认值', () => {
    const storage = createMemoryStorage();

    expect(readMediaSortPreference('movie', storage)).toEqual({
      sortOption: DEFAULT_SORT_OPTION,
      sortOrder: DEFAULT_SORT_ORDER,
    });
    expect(DEFAULT_SORT_OPTION).toBe('name');
    expect(DEFAULT_SORT_ORDER).toBe('asc');
  });

  it('写入后重新读取可恢复排序，包含 created + desc', () => {
    const storage = createMemoryStorage();

    writeMediaSortPreference('movie', { sortOption: 'created', sortOrder: 'desc' }, storage);

    expect(storage.getItem(getMediaSortPreferenceKey('movie'))).toBe(
      JSON.stringify({ sortOption: 'created', sortOrder: 'desc' })
    );
    expect(readMediaSortPreference('movie', storage)).toEqual({
      sortOption: 'created',
      sortOrder: 'desc',
    });
  });

  it('电影与剧集排序偏好互不干扰', () => {
    const storage = createMemoryStorage();

    writeMediaSortPreference('movie', { sortOption: 'created', sortOrder: 'desc' }, storage);
    writeMediaSortPreference('tv', { sortOption: 'year', sortOrder: 'asc' }, storage);

    expect(getMediaSortPreferenceKey('movie')).not.toBe(getMediaSortPreferenceKey('tv'));
    expect(readMediaSortPreference('movie', storage)).toEqual({
      sortOption: 'created',
      sortOrder: 'desc',
    });
    expect(readMediaSortPreference('tv', storage)).toEqual({
      sortOption: 'year',
      sortOrder: 'asc',
    });
  });

  it('损坏 JSON 安全回退默认值', () => {
    const storage = createMemoryStorage({
      [getMediaSortPreferenceKey('movie')]: '{not valid json',
    });

    expect(readMediaSortPreference('movie', storage)).toEqual({
      sortOption: 'name',
      sortOrder: 'asc',
    });
  });

  it('非法 sortOption 或 sortOrder 安全回退默认值', () => {
    const invalidOptionStorage = createMemoryStorage({
      [getMediaSortPreferenceKey('movie')]: JSON.stringify({
        sortOption: 'unknown',
        sortOrder: 'desc',
      }),
    });
    const invalidOrderStorage = createMemoryStorage({
      [getMediaSortPreferenceKey('tv')]: JSON.stringify({
        sortOption: 'created',
        sortOrder: 'sideways',
      }),
    });
    const nonObjectStorage = createMemoryStorage({
      [getMediaSortPreferenceKey('tv')]: JSON.stringify(['created', 'desc']),
    });

    expect(readMediaSortPreference('movie', invalidOptionStorage)).toEqual({
      sortOption: 'name',
      sortOrder: 'asc',
    });
    expect(readMediaSortPreference('tv', invalidOrderStorage)).toEqual({
      sortOption: 'name',
      sortOrder: 'asc',
    });
    expect(readMediaSortPreference('tv', nonObjectStorage)).toEqual({
      sortOption: 'name',
      sortOrder: 'asc',
    });
  });

  it('localStorage 不可用或读写抛异常时不崩溃', () => {
    const throwingStorage = createThrowingStorage();

    expect(readMediaSortPreference('movie', throwingStorage)).toEqual({
      sortOption: 'name',
      sortOrder: 'asc',
    });
    expect(() =>
      writeMediaSortPreference('movie', { sortOption: 'status', sortOrder: 'desc' }, throwingStorage)
    ).not.toThrow();

    // 传入 null 模拟无 window/localStorage 的环境（如 Node 单测）。
    expect(readMediaSortPreference('tv', null)).toEqual({
      sortOption: 'name',
      sortOrder: 'asc',
    });
    expect(() =>
      writeMediaSortPreference('tv', { sortOption: 'status', sortOrder: 'desc' }, null)
    ).not.toThrow();
  });

  it('排序值与方向校验函数只接受合法字面量', () => {
    expect(isSortOption('name')).toBe(true);
    expect(isSortOption('year')).toBe(true);
    expect(isSortOption('created')).toBe(true);
    expect(isSortOption('status')).toBe(true);
    expect(isSortOption('Name')).toBe(false);
    expect(isSortOption(undefined)).toBe(false);

    expect(isSortOrder('asc')).toBe(true);
    expect(isSortOrder('desc')).toBe(true);
    expect(isSortOrder('ASC')).toBe(false);
    expect(isSortOrder(null)).toBe(false);
  });
});
