export function getDeviceCapabilities(){
 const notifications='Notification' in window;
 return {notificationsSupported:notifications,notificationPermission:notifications?Notification.permission:'unsupported',vibrationSupported:typeof navigator.vibrate==='function',audioSupported:typeof Audio!=='undefined',isInstalledPwa:window.matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true,serviceWorkerSupported:'serviceWorker' in navigator,serviceWorkerControlled:'serviceWorker' in navigator&&!!navigator.serviceWorker.controller};
}
export async function requestNotificationPermission(){if(!('Notification' in window))throw new Error('此瀏覽器不支援通知');return Notification.requestPermission();}
