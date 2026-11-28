"use client";

import { useEffect, useState } from "react";

/**
 * Ob der Browser Netz sieht. `navigator.onLine` ist optimistisch — es sagt
 * nur, dass eine Schnittstelle aktiv ist. Für die Anzeige genügt das: der
 * tatsächliche Zustand steht an der Queue im Lauf-Screen.
 */
export function useOnline(): boolean {
  // Serverseitig gibt es kein Netz-Ereignis; „online" ist die ruhige Annahme.
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();

    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return online;
}
