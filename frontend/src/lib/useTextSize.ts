import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import type { ReportDefinition, TextSize } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import { useBranding } from "../config/BrandingContext";
import { useT } from "../i18n";
import { resolveTextSize } from "./textSize";

/**
 * Feature 065: the text size a report draws with, and the viewer's own choice.
 *
 * The viewer's choice is an account preference (`PATCH /api/me/preferences`, not a URL key), saved
 * once for every dashboard. It is applied optimistically and then to the account, like the theme;
 * while signed out it simply is not saved. `null` means «Predeterminado»: the report's
 * `appearance.text_size`, then the installation's setting.
 */
export function useReportTextSize(def: ReportDefinition | null) {
  const { user, setUser } = useAuth();
  const branding = useBranding();
  const toast = useToast();
  const t = useT();
  const [choice, setChoice] = useState<TextSize | null>(user?.text_size ?? null);

  useEffect(() => {
    setChoice(user?.text_size ?? null);
  }, [user?.text_size]);

  const value = resolveTextSize(choice, def?.appearance?.text_size, branding.text_size);

  const set = useCallback(
    async (next: TextSize | null) => {
      setChoice(next);
      if (!user) return;
      try {
        const saved = await api.patch<{ text_size: TextSize | null }>(
          "/api/me/preferences",
          { text_size: next },
        );
        setUser({ ...user, text_size: saved.text_size });
      } catch {
        // The applied size stays on screen; the account keeps the previous one until it saves.
        toast(t.theme.saveFailed, "warning");
      }
    },
    [user, setUser, toast, t],
  );

  return { value, choice, set };
}
