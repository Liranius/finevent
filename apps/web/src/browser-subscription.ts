import { api, type Device, type Status, vapidBytes } from './api';
import { pushDeadline } from './push-timeout';

let pendingSubscription: Promise<PushSubscription> | undefined;

export function supportsBrowserPush() {
  return (
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function browserSubscription(
  label: string,
  devices: Device[],
  publicKey: () => string | Promise<string>,
  phase: (message: string) => void,
) {
  // This quick check covers Chinese names and ASCII case variants. Registration
  // decides ownership by endpoint and checks every name atomically on the server.
  const labelKey = (value: string) =>
    value.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  const key = labelKey(label);
  const matches = (device: Device) => labelKey(device.label) === key;
  if (devices.some(matches)) {
    phase('正在核对设备名称…');
    if (Notification.permission === 'granted') {
      const current = await pushDeadline(
        navigator.serviceWorker.ready.then((worker) => worker.pushManager.getSubscription()),
        10000,
        '暂时无法确认这台设备的订阅，请重试。',
      );
      if (current) return current;
    }
    // A device might have been removed since the form opened.
    const latest = await api<Pick<Status, 'devices'>>('status');
    if (latest.devices.some(matches)) throw new Error('设备名称已被使用，请换一个名称。');
  }
  phase('正在等待浏览器通知权限…');
  const permission = await pushDeadline(
    Notification.requestPermission(),
    90000,
    '等待通知权限超时，请确认浏览器提示后重试。',
  );
  if (permission !== 'granted') throw new Error('通知权限尚未开启，请在浏览器站点设置中允许通知。');
  phase('正在准备通知服务…');
  const worker = await pushDeadline(
    navigator.serviceWorker.ready,
    10000,
    '通知服务尚未就绪，请刷新后重试。',
  );
  phase('正在连接浏览器推送服务，最多等待 45 秒…');
  pendingSubscription ??= worker.pushManager
    .getSubscription()
    .then(
      async (subscription) =>
        subscription ??
        worker.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidBytes(await publicKey()),
        }),
    )
    .finally(() => {
      pendingSubscription = undefined;
    });
  return pushDeadline(
    pendingSubscription,
    45000,
    '连接浏览器推送服务超时。请检查网络后重试；后台连接可能仍在继续，重试会复用该连接。',
  );
}
