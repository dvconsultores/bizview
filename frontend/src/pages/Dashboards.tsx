import { useNavigate } from "react-router";
import { DashboardCatalog } from "../components/DashboardCatalog";
import { useToast } from "../components/Toast";
import { VoiceButton } from "../components/voice/VoiceButton";
import { useT } from "../i18n";
import type { ResolvedIntent } from "../voice/types";
import { useVoice } from "../voice/useVoice";

/** Tableros: every dashboard the user can open, as a grid or a table, with search.
 * Feature 069: a granted reader may also open one by name — the only voice command that makes
 * sense before a dashboard is open. */
export function Dashboards() {
  const t = useT();
  const navigate = useNavigate();
  const toast = useToast();
  const voice = useVoice({
    reportId: null,
    context: () => ({}),
    onApply: (resolved: ResolvedIntent) => {
      if (resolved.action !== "open" || !resolved.dashboard) return;
      const from = window.location.pathname + window.location.search;
      navigate(resolved.dashboard.path);
      toast(t.voice.summary.open(resolved.dashboard.title), "success", {
        label: t.voice.undo,
        onClick: () => navigate(from),
      });
    },
  });
  return (
    <div>
      <DashboardCatalog
        heading={(count) => (
          <>
            <h1 className="text-xl font-bold tracking-tight text-ink">{t.home.title}</h1>
            <p className="text-sm text-ink-muted">
              {t.home.pageSubtitle}
              {count !== null ? ` · ${t.home.count(count)}` : ""}
            </p>
          </>
        )}
      />
      <VoiceButton voice={voice} />
    </div>
  );
}
