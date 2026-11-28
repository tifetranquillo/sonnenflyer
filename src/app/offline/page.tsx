import { EmptyState } from "@/components/ui/Screen";

/**
 * Ausweichseite des Service Workers. Sie wird nur gezeigt, wenn ein Screen
 * noch nie geladen war und das Netz fehlt.
 */
export default function OfflinePage() {
  return (
    <main className="absolute inset-0 flex items-center justify-center">
      <EmptyState
        title="Kein Netz"
        description="Dieser Teil der App war noch nicht geladen. Aufgezeichnete GPS-Punkte und der Flyer-Zähler bleiben gespeichert und gehen raus, sobald es wieder geht."
      />
    </main>
  );
}
