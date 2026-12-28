"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { IconButton } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import {
  dismissNotification,
  getNotifications,
  getServerNotifications,
  type Notification,
  subscribeToNotifications,
} from "@/lib/notifications";

export const MAX_VISIBLE_NOTIFICATIONS = 3;
export const NOTIFICATION_MS = 8000;

export function Notifications() {
  const notifications = useSyncExternalStore(subscribeToNotifications, getNotifications, getServerNotifications);
  const region = useRef<HTMLDivElement>(null);
  const visible = notifications.slice(0, MAX_VISIBLE_NOTIFICATIONS);
  const newestId = Math.max(0, ...visible.map((notification) => notification.id));

  useEffect(() => {
    if (region.current) {
      raiseAboveDialogs(region.current, newestId > 0);
    }
  }, [newestId]);

  return (
    <div
      ref={region}
      popover="manual"
      className="pointer-events-none fixed inset-x-0 top-[calc(var(--visible-top,0px)+1rem)] bottom-auto mx-auto w-[calc(100%-2rem)] max-w-md overflow-visible bg-transparent"
    >
      <div className="flex flex-col gap-2">
        {visible.map((notification) => (
          <NotificationCard key={notification.id} notification={notification} />
        ))}
      </div>
    </div>
  );
}

function NotificationCard({ notification }: { notification: Notification }) {
  const { id, message } = notification;
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) {
      return;
    }
    const timer = setTimeout(() => dismissNotification(id), NOTIFICATION_MS);
    return () => clearTimeout(timer);
  }, [id, isPaused]);

  return (
    <Surface
      role="alert"
      variant="floating"
      padding="sm"
      className="pointer-events-auto flex animate-rise-in items-start gap-2"
      onPointerEnter={() => setIsPaused(true)}
      onPointerLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <p className="min-w-0 flex-1 py-1 pl-1 text-sm wrap-anywhere text-fg">{message}</p>
      <IconButton label="Dismiss" size="sm" onClick={() => dismissNotification(id)}>
        <X />
      </IconButton>
    </Surface>
  );
}

function raiseAboveDialogs(region: HTMLElement, hasNotifications: boolean) {
  const isInUse = hasNotifications && region.contains(document.activeElement);
  if (isInUse) {
    return;
  }
  region.hidePopover();
  if (hasNotifications) {
    region.showPopover();
  }
}
