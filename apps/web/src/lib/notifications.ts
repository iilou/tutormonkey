export type Notification = {
  id: number;
  message: string;
};

const NONE: Notification[] = [];
const listeners = new Set<() => void>();
let notifications = NONE;
let lastId = 0;

export function notifyError(message: string) {
  lastId += 1;
  const added = { id: lastId, message };
  const repeatedAt = notifications.findIndex((notification) => notification.message === message);
  if (repeatedAt === -1) {
    publish([...notifications, added]);
    return;
  }
  publish(notifications.with(repeatedAt, added));
}

export function dismissNotification(id: number) {
  publish(notifications.filter((notification) => notification.id !== id));
}

export function getNotifications() {
  return notifications;
}

export function getServerNotifications() {
  return NONE;
}

export function subscribeToNotifications(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(next: Notification[]) {
  notifications = next;
  listeners.forEach((listener) => listener());
}
