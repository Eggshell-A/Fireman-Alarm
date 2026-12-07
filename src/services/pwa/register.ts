import { registerSW } from 'virtual:pwa-register';
export function registerOfflineShell(){registerSW({onRegisterError(error){console.error('離線快取註冊失敗',error);}});}
