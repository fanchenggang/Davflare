// Use plain ESM for the Pages Functions compiler as well as Node and Vite.
export default {
  "version": 1,
  "released": ["en", "zh", "zh-TW", "ja", "ko", "de", "ru"],
  "locales": {
    "en":    { "name": "English",  "tag": "en",    "prefix": "/",       "chrome": "en",    "og": "en_US" },
    "zh":    { "name": "简体中文", "tag": "zh-CN", "prefix": "/zh/",    "chrome": "zh_CN", "og": "zh_CN" },
    "zh-TW": { "name": "繁體中文", "tag": "zh-TW", "prefix": "/zh-tw/", "chrome": "zh_TW", "og": "zh_TW" },
    "ja":    { "name": "日本語",   "tag": "ja",    "prefix": "/ja/",    "chrome": "ja",    "og": "ja_JP" },
    "ko":    { "name": "한국어",   "tag": "ko",    "prefix": "/ko/",    "chrome": "ko",    "og": "ko_KR" },
    "de":    { "name": "Deutsch",  "tag": "de",    "prefix": "/de/",    "chrome": "de",    "og": "de_DE" },
    "ru":    { "name": "Русский",  "tag": "ru",    "prefix": "/ru/",    "chrome": "ru",    "og": "ru_RU" }
  }
};
