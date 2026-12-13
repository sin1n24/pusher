// 日英の切り替え。文言は使う場所に T('日本語', 'English') の組で書く（辞書を別に持たないので、訳し漏れが見つけやすい）
import { settings, saveSettings } from './meta.js?v=1';

export const lang = settings.lang || ((navigator.language || '').toLowerCase().startsWith('ja') ? 'ja' : 'en');
document.documentElement.lang = lang;
export const T = (ja, en) => (lang === 'en' ? en : ja);
export function setLang(l) { settings.lang = l; saveSettings(); location.reload(); }
