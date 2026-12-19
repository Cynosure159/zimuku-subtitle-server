import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import zh from './locales/zh.json';

type LocaleMessages = { [key: string]: string | LocaleMessages };

const locales: Record<string, LocaleMessages> = { en, zh };

function flattenMessages(messages: LocaleMessages, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(messages)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      result[fullKey] = value;
    } else {
      Object.assign(result, flattenMessages(value, fullKey));
    }
  }
  return result;
}

const flattenedLocales = Object.fromEntries(
  Object.entries(locales).map(([lang, messages]) => [lang, flattenMessages(messages)])
);

const translationSources = import.meta.glob<string>(
  ['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'],
  { query: '?raw', import: 'default', eager: true }
);

const translationCallPattern = /(?<![A-Za-z0-9_$])(?:i18n\.)?(?:t|translate)\(\s*(['"`])((?:\\.|(?!\1)[^\\])*?)\1/g;

function extractReferencedKeys(): Map<string, string[]> {
  const keys = new Map<string, string[]>();
  for (const [path, source] of Object.entries(translationSources)) {
    for (const match of source.matchAll(translationCallPattern)) {
      const key = match[2];
      // 动态模板 key 无法静态解析，交由运行时处理；其余字面量 key 都必须可解析。
      if (!key || key.includes('${')) continue;
      const paths = keys.get(key) ?? [];
      paths.push(path);
      keys.set(key, paths);
    }
  }
  return keys;
}

function resolveTranslation(locale: Record<string, string>, key: string): string | undefined {
  const direct = locale[key];
  if (direct !== undefined) return direct;
  // i18next 复数 key 形如 `<key>_one` / `<key>_other`。
  return locale[`${key}_other`] ?? locale[`${key}_one`];
}

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map(match => match[1]).sort();
}

describe('i18n locale resources', () => {
  it('所有语言包的 key 集合完全一致且值均为非空字符串', () => {
    const baseLanguage = 'zh';
    const baseKeys = Object.keys(flattenedLocales[baseLanguage]).sort();

    for (const [language, messages] of Object.entries(locales)) {
      const keys = Object.keys(flattenedLocales[language]).sort();
      expect(keys, `${language} 的 key 集合应与 ${baseLanguage} 一致`).toEqual(baseKeys);

      const emptyKeys = Object.entries(flattenedLocales[language])
        .filter(([, value]) => value.trim().length === 0)
        .map(([key]) => key);
      expect(emptyKeys, `${language} 不应存在空翻译`).toEqual([]);

      // 嵌套节点本身不能是空对象。
      const emptyObjects: string[] = [];
      const checkEmptyObjects = (node: LocaleMessages, prefix = ''): void => {
        for (const [key, value] of Object.entries(node)) {
          const fullKey = prefix ? `${prefix}.${key}` : key;
          if (typeof value === 'string') continue;
          if (Object.keys(value).length === 0) emptyObjects.push(fullKey);
          checkEmptyObjects(value, fullKey);
        }
      };
      checkEmptyObjects(messages);
      expect(emptyObjects, `${language} 不应存在空对象`).toEqual([]);
    }
  });

  it('所有语言包中同名 key 的插值变量保持一致', () => {
    const languages = Object.keys(flattenedLocales);
    const allKeys = Object.keys(flattenedLocales[languages[0]]);

    for (const key of allKeys) {
      const placeholders = extractPlaceholders(flattenedLocales[languages[0]][key]);
      for (const language of languages.slice(1)) {
        expect(
          extractPlaceholders(flattenedLocales[language][key]),
          `${key} 在 ${language} 中的插值变量应与 ${languages[0]} 一致`
        ).toEqual(placeholders);
      }
    }
  });

  it('源码中所有静态 t()/translate() 字面量 key 在每个语言包中均可解析为非空翻译', () => {
    const referencedKeys = extractReferencedKeys();
    expect(referencedKeys.size).toBeGreaterThan(0);

    const missing: string[] = [];
    for (const [key, paths] of referencedKeys) {
      for (const [language, locale] of Object.entries(flattenedLocales)) {
        const translation = resolveTranslation(locale, key);
        if (translation === undefined || translation.trim().length === 0) {
          missing.push(`[${language}] ${key} (${paths.join(', ')})`);
        }
      }
    }

    expect(missing, `以下被引用的 i18n key 在语言包中缺失或为空:\n${missing.join('\n')}`).toEqual([]);
  });
});
