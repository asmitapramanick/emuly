"use client";

import { useEffect } from "react";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/;

/** Registers public/sw-dev.js (a media cache) on localhost in dev. On any other host it removes every service worker. */
export function DevServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    if (process.env.NODE_ENV === "development" && LOCAL.test(location.hostname)) {
      sw.register("/sw-dev.js").catch((error: unknown) => console.warn("Dev media cache did not start:", error));
      return;
    }
    void sw.getRegistrations().then(list => {
      for (const r of list) if (r.active?.scriptURL.endsWith("/sw-dev.js")) void r.unregister();
    });
  }, []);
  return null;
}
