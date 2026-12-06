import { CalendarClock, Code, FileDown, History, Mail, Moon, Share2, Sun, Tv } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { api, ApiError } from "../api/client";
import type {
  Dashboard,
  EmailOptions,
  ReportData,
  ReportDefinition,
  ReportView as ViewPayload,
  SortDirection as TableSort,
  TextSize,
  WebComponent,
} from "../api/types";
import { Alert } from "../components/Alert";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { PageHeader } from "../components/PageHeader";
import { ReportViews, SingleView, VIEW_CARD_PREFIX, sourceView } from "../components/report/ReportViews";
import {
  cardCrossFilter,
  prunedSources,
  toggledCrossFilter,
  type CrossFilterMode,
  type CrossFilterState,
} from "../components/report/crossFilter";
import { cardTitle } from "../lib/cardTitle";
import { CardDialog } from "../components/report/CardDialog";
import { LayoutRenderer, componentView } from "../components/report/LayoutRenderer";
import {
  EntryAnimationContext,
  useEntryAnimation,
} from "../components/report/entryAnimation";
import { CardDataTable } from "../components/report/CardDataTable";
import { RemoteDataTable, type TableRemote } from "../components/report/RemoteDataTable";
import { tableTarget, type TableOpenOptions } from "../lib/reportTable";
import { downloadCardPng } from "../lib/cardPng";
import type { LayoutParamsWiring } from "../components/report/LayoutBlocks";
import { Spinner } from "../components/Spinner";
import { ParamsForm } from "../components/report/ParamsForm";
import { ReportActions } from "../components/report/ReportActions";
import { ReportArea } from "../components/report/ReportArea";
import { ReportMetaLine } from "../components/report/ReportMetaLine";
import { ReportSheet } from "../components/report/ReportSheet";
import { ReportParamsPanel } from "../components/report/ReportParamsPanel";
import type { ParameterChip } from "../components/report/ParameterChips";
import { Button } from "../components/Button";
import { View } from "../components/View";
import type { MultiSelectOptions } from "../components/MultiSelect";
import { useAuth } from "../auth/AuthContext";
import { recordRecent } from "../lib/dashboardPrefs";
import { readViewerMode, reportMode, writeViewerMode, type ReportMode } from "../theme/library";
import { useReportTextSize } from "../lib/useTextSize";
import { useTableCompare, withTableCompare } from "../lib/tableCompare";
import type { ThemeMode } from "../theme/themes";
import { t as liveT, useLocale, useT } from "../i18n";
import { localized } from "../lib/labels";
import {
  csvFileName,
  downloadCsv,
  toCsv,
  toCsvSections,
  viewCsvTable,
  type CsvTable,
} from "../lib/csv";
import {
  parseViewState,
  togglePanel,
  withViewState,
  type ReportViewState,
} from "../lib/reportView";
import {
  defaultSelection,
  filterOptionsQuery,
  isIncompleteCustom,
  unknownFilterIds,
  parseSelection,
  preserveDialogKeys,
  sameSelection,
  selectionQuery,
  serializeSelection,
  sourceQuery,
  withoutFilterValue,
  type ReportSelection,
} from "../lib/reportQuery";
import {
  formatClock,
  useAutoRefresh,
  useAutoRefreshMode,
} from "../lib/autoRefresh";
import { AutoRefreshStatusLine } from "../components/report/AutoRefreshControl";
import { TvLayout } from "../components/report/TvLayout";
import { useHideShellChrome } from "../components/ShellChrome";
import {
  enterFullscreen,
  exitFullscreen,
  fullscreenSupported,
  isFullscreen,
  onFullscreenChange,
} from "../lib/fullscreen";
import { freshnessText, isStale, staleText } from "../lib/freshness";
import { formatRange } from "../lib/numbers";
import { useToast } from "../components/Toast";
import { useTheme } from "../theme/ThemeContext";
import { EmailSendPanel } from "../components/sharing/EmailSendPanel";
import { SendHistoryPanel } from "../components/sharing/SendHistory";
import { ShareLinksPanel } from "../components/sharing/ShareLinksPanel";
import { WidgetsPanel } from "../components/sharing/WidgetsPanel";
import { SubscriptionsPanel } from "../components/sharing/SubscriptionsPanel";
import { VoiceButton } from "../components/voice/VoiceButton";
import { AnalyticsAsk } from "../components/analytics/AnalyticsAsk";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { useVoice } from "../voice/useVoice";
import { applyVoiceIntent } from "../voice/applyIntent";
import { summarizeIntent } from "../voice/summary";
import { speakReply } from "../api/voice";
import type { ResolvedIntent } from "../voice/types";

async function downloadPdf(
  id: string,
  query: string,
  filename: string,
  defaultMessage: string,
) {
  const res = await fetch(`/api/reports/${encodeURIComponent(id)}/pdf${query}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-Requested-With": "fetch" },
  });
  if (!res.ok) {
    let message = defaultMessage;
    try {
      message = (await res.json()).error?.message ?? defaultMessage;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Report definitions already loaded in this tab (by report id). */
const definitionCache = new Map<string, ReportDefinition>();

export function ReportView() {
  const t = useT();
  const { locale } = useLocale();
  const { user } = useAuth();
  const toast = useToast();
  const { id = "" } = useParams();
  const [tableCompare, setTableCompare] = useTableCompare(user?.id, id);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [def, setDef] = useState<ReportDefinition | null>(null);
  const [data, setData] = useState<ReportData | null>(null);
  const [dataQuery, setDataQuery] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  // Feature 030: filters open the side/bottom sheet; parameters open a compact inline panel.
  const [panel, setPanel] = useState<"filters" | "params" | null>(null);
  const { setPalette, tokens, resolved } = useTheme();
  const [shownAt, setShownAt] = useState<Date | null>(null);
  const [storedMode, setStoredMode] = useAutoRefreshMode(id);
  const [fs, setFs] = useState(() => isFullscreen());
  const enteredFsRef = useRef(false);
  const exitTvRef = useRef<() => void>(() => undefined);

  const queryRef = useRef<string | null>(null);
  const versionRef = useRef<string | null>(null);
  const loadingRef = useRef(false);
  const etagRef = useRef<string | null>(null);
  const etagQueryRef = useRef<string | null>(null);

  const tv = params.get("tv") === "1";

  // Feature 056: one card full screen, shareable as `?ampliar=<component id>`; TV mode ignores it.
  const maximizedId = tv ? null : params.get("ampliar");
  const maximize = useCallback((id: string, replace = false) => {
    const next = new URLSearchParams(params);
    next.set("ampliar", id);
    // Feature 064: moving between cards keeps the table mode.
    if (next.has("tabla")) next.set("tabla", id);
    setParams(next, { replace });
  }, [params, setParams]);
  const closeMaximized = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete("ampliar");
    next.delete("tabla");
    setParams(next, { replace: true });
  }, [params, setParams]);

  // Feature 064: `?tabla=<id>` opens a card's rows; with `?ampliar` it is the dialog's table mode.
  const tableId = tv ? null : params.get("tabla");
  // Feature 067: the negatives legend opens the table ascending; every other entry point descends.
  const [tableDir, setTableDir] = useState<TableSort>("desc");
  const openTable = useCallback((id: string, options?: TableOpenOptions) => {
    setTableDir(options?.dir === "asc" ? "asc" : "desc");
    const next = new URLSearchParams(params);
    next.set("tabla", id);
    // A history entry, so Back closes the table like Esc.
    setParams(next);
  }, [params, setParams]);
  const closeTable = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete("tabla");
    setParams(next, { replace: true });
  }, [params, setParams]);
  const setMaximizedMode = useCallback((mode: "chart" | "table") => {
    if (!maximizedId) return;
    const next = new URLSearchParams(params);
    if (mode === "table") next.set("tabla", maximizedId);
    else next.delete("tabla");
    setParams(next, { replace: true });
  }, [maximizedId, params, setParams]);


  // Feature 053: one sheet, two tabs. Both actions open it on their tab; pressing the tab that is
  // already shown closes it (the toggle the report page always had).
  const openFilters = useCallback(() => setPanel((current) => togglePanel(current, "filters")), []);
  const toggleParams = useCallback(() => setPanel((current) => togglePanel(current, "params")), []);
  const closePanel = useCallback(() => setPanel(null), []);

  /** The report's own theme (`layout.theme.id`, or its deprecated alias `palette`) wins over the
   * installation's; the selector in Parámetros applies a viewer-side preview until the declared
   * value is edited in the project. */
  const declaredTheme = def?.layout?.theme;
  const declaredPalette = declaredTheme?.id ?? declaredTheme?.palette ?? null;
  const declaredMode: ReportMode = reportMode(declaredTheme);
  /** The reader's own palette and light/dark for this view (053): URL first, then the stored choice
   * for this report, then what the report declares. */
  const viewState = useMemo<ReportViewState>(() => {
    const fromUrl = parseViewState(params);
    return { theme: fromUrl.theme, mode: fromUrl.mode ?? readViewerMode(id) };
  }, [params, id]);
  const setView = useCallback(
    (change: Partial<ReportViewState>) => {
      if (change.mode !== undefined) writeViewerMode(id, change.mode);
      setParams(withViewState(params, change), { replace: true });
    },
    [id, params, setParams],
  );
  useEffect(() => {
    setPalette(viewState.theme ?? declaredPalette);
  }, [viewState.theme, declaredPalette, setPalette]);
  useEffect(() => () => setPalette(null), [setPalette]);
  const areaMode: ThemeMode =
    viewState.mode ?? (declaredMode === "auto" ? resolved : declaredMode);
  const toggleMode = () => {
    const next: ThemeMode = areaMode === "dark" ? "light" : "dark";
    setView({ mode: next });
  };

  // TV mode is meant to be looked at, not worked in: the chrome steps aside with it.
  useHideShellChrome(tv);

  useEffect(() => {
    return onFullscreenChange(() => {
      const now = isFullscreen();
      setFs(now);
      if (!now && enteredFsRef.current) {
        enteredFsRef.current = false;
        exitTvRef.current();
      }
    });
  }, []);

  useEffect(() => {
    if (!tv) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        exitTvRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tv]);

  // A definition seen before is used at once (the data request starts without waiting) and
  // refreshed in the background; the page only updates if it changed (a new version applied).
  useEffect(() => {
    let cancelled = false;
    const known = definitionCache.get(id);
    setDef(known ?? null);
    setError(null);
    api
      .get<ReportDefinition>(`/api/reports/${encodeURIComponent(id)}`)
      .then((d) => {
        if (cancelled) return;
        definitionCache.set(id, d);
        if (!known || JSON.stringify(known) !== JSON.stringify(d)) setDef(d);
      })
      .catch((e) => {
        if (cancelled) return;
        definitionCache.delete(id);
        setDef(null);
        setError(e instanceof ApiError ? e.message : t.common.unexpected);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Opened successfully: listed under "Recientes" on the home page (this user, this device).
  const loaded = def !== null;
  useEffect(() => {
    if (loaded && user) recordRecent(user.id, `/r/${id}`);
  }, [loaded, user, id]);

  const [sharePanel, setSharePanel] = useState<
    "share" | "email" | "sends" | "schedules" | "widgets" | null
  >(null);
  const [dashCode, setDashCode] = useState<string | null>(null);
  const [emailAvailable, setEmailAvailable] = useState(false);
  // Feature 063b: the card that was clicked for each filtered dimension. It lives in memory only,
  // never in the URL, so a reload leaves every card filtered.
  const [sources, setSources] = useState<Record<string, string>>({});

  useEffect(() => {
    setSharePanel(null);
    let cancelled = false;
    void (async () => {
      try {
        const dashboards = await api.get<{ items: Dashboard[] }>(
          "/api/dashboards",
        );
        if (cancelled) return;
        const match = dashboards.items.find(
          (dashboard) => dashboard.path === `/r/${id}`,
        );
        if (!match) {
          setDashCode(null);
          setEmailAvailable(false);
          return;
        }
        setDashCode(match.code);
        try {
          const emailOptions = await api.get<EmailOptions>(
            `/api/dashboards/${encodeURIComponent(match.code)}/email`,
          );
          if (!cancelled) setEmailAvailable(emailOptions.available);
        } catch {
          if (!cancelled) setEmailAvailable(false);
        }
      } catch {
        if (!cancelled) {
          setDashCode(null);
          setEmailAvailable(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const applied = useMemo(
    () => (def ? parseSelection(params, def) : null),
    [params, def],
  );
  // Feature 065: installation default → report override → the viewer's own choice.
  const textSize = useReportTextSize(def);
  const incompleteCustom = applied ? isIncompleteCustom(applied) : false;
  const unknownFilters = useMemo(() => (def ? unknownFilterIds(params, def) : []), [params, def]);
  const query =
    applied && def && !incompleteCustom
      ? withTableCompare(
          selectionQuery(applied, def) + sourceQuery(sources, applied.filters), tableCompare)
      : null;
  // Feature 073: a filter/parameter/period change may replay the one short fade; a scheduled
  // refresh reuses the same key.
  const entryKey = useEntryAnimation(query);

  useEffect(() => {
    if (!def || query === null) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getConditional<ReportData>(
        `/api/reports/${encodeURIComponent(id)}/data${query}`,
        etagQueryRef.current === query ? etagRef.current : null,
      )
      .then((result) => {
        if (cancelled) return;
        if (result.notModified) {
          // The payload on screen is already this selection's: no data state changes, no tiles
          // re-rendered, no skeleton.
          etagRef.current = result.etag;
          etagQueryRef.current = query;
          setLoading(false);
          return;
        }
        if (!result.data) {
          setLoading(false);
          return;
        }
        etagRef.current = result.etag;
        etagQueryRef.current = query;
        setData(result.data);
        setDataQuery(query);
        setLoading(false);
        setShownAt(new Date());
      })
      .catch((e) => {
        if (cancelled) return;
        // Stale-while-revalidate: a failed filter fetch keeps the previous payload on screen.
        setError(e instanceof ApiError ? e.message : t.common.unexpected);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [def, id, query]);

  const fresh = data !== null && dataQuery === query;
  queryRef.current = query;
  versionRef.current = fresh && data ? data.freshness.data_version : null;
  loadingRef.current = loading;

  const apply = useCallback(
    (s: ReportSelection) => {
      if (!def || !applied || sameSelection(s, applied)) return;
      // Feature 063b: a dimension that no longer filters stops having a source card.
      setSources((current) => prunedSources(current, s.filters));
      // The selection is rewritten from scratch; the reader's own view keys must survive it.
      const next = serializeSelection(s, def);
      for (const [key, value] of Object.entries(parseViewState(params))) {
        if (value !== null) next.set(key, value);
      }
      // Feature 067: the dialog that produced the click stays open and refreshes in place.
      setParams(preserveDialogKeys(next, params), { replace: true });
    },
    [def, applied, params, setParams],
  );

  /** Feature 053: a parameter chip restores that parameter's default (and its URL key). */
  const removeParameterChip = useCallback(
    (chip: ParameterChip) => {
      if (!def || !applied) return;
      if (chip.key === "period") {
        apply({ ...applied, period: def.periods.default, from: "", to: "" });
      } else if (chip.key === "compare") {
        apply({ ...applied, compare: def.compare.default });
      } else if (chip.key === "theme") {
        setView({ theme: null });
      } else {
        setView({ mode: null });
      }
    },
    [applied, apply, def, setView],
  );

  /** The Parámetros tab's Limpiar: the report's defaults and the reader's own view, in one write so
   * the two updates cannot overwrite each other. */
  const clearAll = useCallback(() => {
    if (!def || !applied) return;
    writeViewerMode(id, null);
    setSources({});
    setParams(serializeSelection(defaultSelection(def), def), { replace: true });
  }, [applied, def, id, setParams]);

  /** Feature 063b: the chip row's Limpiar removes every applied filter; period and comparison
   * stay as they are. */
  const clearFilters = useCallback(() => {
    if (!applied) return;
    setSources({});
    apply({ ...applied, filters: {} });
  }, [applied, apply]);

  const refreshData = useCallback(async (): Promise<boolean> => {
    const q = queryRef.current;
    if (q === null || loadingRef.current) return false;
    const y = window.scrollY;
    const result = await api.getConditional<ReportData>(
      `/api/reports/${encodeURIComponent(id)}/data${q}`,
      etagQueryRef.current === q ? etagRef.current : null,
    );
    if (queryRef.current !== q) return false;
    // Feature 073: a 304 or the same `data_version` keeps the current payload object. No setState,
    // so no card re-renders and no bar/legend can blink.
    if (result.notModified || !result.data) {
      etagRef.current = result.etag;
      etagQueryRef.current = q;
      return true;
    }
    const d = result.data;
    etagRef.current = result.etag;
    etagQueryRef.current = q;
    const changed = d.freshness.data_version !== versionRef.current;
    if (!changed) return true;
    setData(d);
    setDataQuery(q);
    setError(null);
    const now = new Date();
    setShownAt(now);
    toast(liveT.autoRefresh.updated(formatClock(now))); // live binding: a language switch must not restart auto-refresh
    requestAnimationFrame(() => {
      if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    });
    return true;
  }, [id, toast]);

  const effectiveMode =
    tv && storedMode === "off" ? ("data" as const) : storedMode;

  const { status: autoStatus } = useAutoRefresh({
    reportId: id,
    mode: def ? effectiveMode : "off",
    currentVersion: fresh && data ? data.freshness.data_version : null,
    onRefresh: refreshData,
  });

  const exitTv = useCallback(() => {
    enteredFsRef.current = false;
    void exitFullscreen();
    const next = new URLSearchParams(params);
    next.delete("tv");
    setParams(next, { replace: true });
  }, [params, setParams]);

  exitTvRef.current = exitTv;

  const enterTv = useCallback(() => {
    const next = new URLSearchParams(params);
    next.set("tv", "1");
    setParams(next, { replace: true });
    void enterFullscreen().then((ok) => {
      enteredFsRef.current = ok;
    });
  }, [params, setParams]);

  const onFullscreen = useCallback(() => {
    void enterFullscreen().then((ok) => {
      enteredFsRef.current = ok;
    });
  }, []);

  const loadOptions = useCallback(
    (filterId: string, base: ReportSelection, q: string) =>
      api.get<MultiSelectOptions>(
        `/api/reports/${encodeURIComponent(id)}/filters/${encodeURIComponent(filterId)}${filterOptionsQuery(base, q)}`,
      ),
    [id],
  );

  const exportPdf = useCallback(() => {
    // Feature 063b: the PDF prints the filtered dashboard, not the on-screen source card, so it is
    // asked for with the shareable selection (no `source.` cards).
    const pdfQuery = applied && def
      ? withTableCompare(selectionQuery(applied, def), tableCompare) : null;
    if (pdfQuery === null) return;
    setPdfBusy(true);
    setPdfError(null);
    const range = fresh && data ? data.selection.current : null;
    const filename = `${id}${range ? `-${range.from}-${range.to}` : ""}.pdf`;
    downloadPdf(id, pdfQuery, filename, t.reportParams.pdfError)
      .catch((e: Error) => setPdfError(e.message))
      .finally(() => setPdfBusy(false));
  }, [applied, data, def, fresh, id, t, tableCompare]);

  const exportCsv = useCallback(() => {
    if (!fresh || !data) return;
    const tables: CsvTable[] = data.views
      .map((v) => viewCsvTable(v))
      .filter((table): table is CsvTable => table !== null);
    if (tables.length === 0) return;
    const range = data.selection.current;
    const filename = csvFileName(`${id}-${range.from}-${range.to}`);
    const text =
      tables.length === 1
        ? toCsv(tables[0].columns, tables[0].rows)
        : toCsvSections(tables);
    downloadCsv(filename, text);
  }, [data, fresh, id]);

  const csvBase = fresh && data
    ? `${id}-${data.selection.current.from}-${data.selection.current.to}`
    : undefined;

  const ready = fresh && !loading;
  const csvAvailable = fresh && !!data?.views.some(
    (v) => !v.error && !v.empty && (v.type === "table" || v.type === "ranking"),
  );

  const activeCount = useMemo(() => {
    if (!applied || !def) return 0;
    return def.filters.reduce(
      (sum, f) => sum + (applied.filters[f]?.length ?? 0),
      0,
    );
  }, [applied, def]);

  // Feature 026: a layout's `filters` component reuses this screen's filter state, so the layout
  // never grows a second one.
  const layoutParams = useMemo<LayoutParamsWiring | undefined>(
    () => (applied ? { applied, onApply: apply, loadOptions } : undefined),
    [applied, apply, loadOptions],
  );

  // Feature 063/063b: a click adds the value to its dimension (or opens a new one), and the card it
  // happened in becomes that dimension's source. `replace` restores 063's single-selection gesture.
  const crossFilterMode: CrossFilterMode =
    def?.interactions?.cross_filter_mode === "replace" ? "replace" : "add";
  const crossFilter = useMemo<CrossFilterState | undefined>(() => {
    if (!def || !applied) return undefined;
    return {
      enabled: def.interactions?.cross_filter !== false,
      mode: crossFilterMode,
      filters: applied.filters,
      toggle: (dimension, value, additive, source) => {
        const filters = toggledCrossFilter(
          applied.filters, dimension, value, additive, crossFilterMode);
        const next: Record<string, string> = { ...sources };
        if (source) next[dimension] = source;
        setSources(prunedSources(next, filters));
        apply({ ...applied, filters });
      },
    };
  }, [applied, apply, def, crossFilterMode, sources]);

  // Feature 069: one push-to-talk command; the server's validated intent is applied through the
  // same URL state Parámetros/Filtros use, with a toast and Deshacer.
  const speakRef = useRef(false);
  const [speakPending, setSpeakPending] = useState(false);
  const voice = useVoice({
    reportId: id,
    context: () => ({
      maximized: maximizedId,
      table: tableId,
      selection: applied ? {
        period: applied.period,
        from: applied.from,
        to: applied.to,
        compare: applied.compare,
        compare_from: applied.compareFrom,
        compare_to: applied.compareTo,
        filters: applied.filters,
      } : undefined,
    }),
    onApply: (resolved: ResolvedIntent) => {
      if (!def || !applied) return;
      const before = new URLSearchParams(params);
      const application = applyVoiceIntent(resolved, def, applied, {
        maximized: maximizedId,
        table: tableId,
      });
      if (application.navigate) {
        const path = location.pathname + location.search;
        navigate(application.navigate);
        toast(summarizeIntent(resolved), "success", {
          label: t.voice.undo,
          onClick: () => navigate(path),
        });
      } else {
        const next = serializeSelection(application.selection, def);
        for (const [key, value] of Object.entries(parseViewState(params))) {
          if (value !== null) next.set(key, value);
        }
        if (application.maximized === null) next.delete("ampliar");
        else if (application.maximized) next.set("ampliar", application.maximized);
        if (application.table === null) next.delete("tabla");
        else if (application.table) next.set("tabla", application.table);
        setSources((current) => prunedSources(current, application.selection.filters));
        setParams(next, { replace: true });
        toast(summarizeIntent(resolved), "success", {
          label: t.voice.undo,
          onClick: () => setParams(new URLSearchParams(before), { replace: true }),
        });
      }
      if (voice.status?.spoken_replies) {
        speakRef.current = true;
        setSpeakPending(true);
      }
    },
  });

  // The optional spoken reply: Bizview builds one sentence from the payload already on screen and
  // only that sentence reaches text to speech (feature 069, FR-015).
  useEffect(() => {
    if (!speakPending || !speakRef.current || !fresh || !data || !def) return;
    speakRef.current = false;
    setSpeakPending(false);
    const kpi = data.views.find(
      (view): view is Extract<ViewPayload, { type: "kpis" }> => view.type === "kpis",
    );
    const item = kpi?.items.find((entry) => !entry.error);
    if (!item) return;
    const period = data.selection.period === "custom"
      ? formatRange(data.selection.current)
      : (t.reportParams.periodLabels[data.selection.period] ?? data.selection.period);
    const compare = data.selection.compare !== "none" && data.selection.previous
      ? (t.reportParams.compareLabels[data.selection.compare] ?? data.selection.compare)
      : "";
    speakReply({
      metric: item.label,
      value: item.value,
      previous: item.previous,
      change_pct: item.change?.pct ?? null,
      format: item.format,
      currency: def.currency,
      period,
      compare,
      locale: locale === "en" ? "en" : "es",
    }).then((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const player = new Audio(url);
      player.onended = () => URL.revokeObjectURL(url);
      void player.play().catch(() => URL.revokeObjectURL(url));
    }).catch(() => undefined);
  }, [speakPending, fresh, data, def, locale, t]);

  const renderViews = useCallback(
    (kpiSize: "normal" | "tv") => {
      if (!data) return null;
      return (
        <ReportViews data={data} def={def!} kpiSize={kpiSize}
          csvBase={kpiSize === "normal" ? csvBase : undefined}
          params={layoutParams}
          crossFilter={crossFilter}
          onMaximize={maximize}
          onViewAsTable={openTable}
          tableCompare={tableCompare}
          onTableCompareChange={setTableCompare} />
      );
    },
    [data, def, csvBase, layoutParams, crossFilter, maximize, openTable, tableCompare,
     setTableCompare],
  );

  // Feature 064: the table a `?tabla=` id names, and its uncut rows.
  const tableCard = useMemo(
    () => (tableId && !maximizedId && data && def ? tableEntry(tableId, data, def, crossFilter) : null),
    [tableId, maximizedId, data, def, crossFilter],
  );
  /** Feature 067: the paged table source of a `?tabla=` id, when the view is a ranking or a table. */
  const tableRemote = useCallback((wanted: string): TableRemote | null => {
    if (!def || !data) return null;
    const target = tableTarget(wanted, data, def);
    const q = queryRef.current;
    if (!target || q === null) return null;
    return {
      base: `/api/reports/${encodeURIComponent(def.id)}/data`,
      query: q,
      view: target.view,
      viewIndex: target.viewIndex,
      component: target.component,
      owner: wanted,
      initialDir: tableDir,
    };
  }, [data, def, tableDir, query]);

  if (!def) {
    return (
      <div>
        <Breadcrumbs back="/" items={[]} />
        {error ? (
          <Alert tone="error">{error}</Alert>
        ) : (
          <div role="status" className="flex justify-center py-12 text-accent">
            <Spinner className="h-8 w-8" />
            <span className="sr-only">{t.common.loading}</span>
          </div>
        )}
      </div>
    );
  }

  if (tv && applied) {
    return (
      <EntryAnimationContext.Provider value={entryKey}>
        <TvLayout
        title={localized(def, "title")}
        periodText={t.reportParams.periodLabels[applied.period] ?? applied.period}
        rangeText={fresh && data ? formatRange(data.selection.current) : null}
        updatedText={freshnessText(data, def)}
        status={<AutoRefreshStatusLine status={autoStatus} lastAt={shownAt} />}
        fullscreenAvailable={fullscreenSupported()}
        fullscreen={fs}
        onFullscreen={onFullscreen}
        onExit={exitTv}
      >
        {error ? <Alert tone="error">{error}</Alert> : null}

        {fresh && data && isStale(data) ? (
          <Alert tone="warning">{staleText(data)}</Alert>
        ) : null}

        {loading && !data ? (
          <div role="status" className="flex justify-center py-12 text-accent">
            <Spinner className="h-8 w-8" />
            <span className="sr-only">{t.common.loading}</span>
          </div>
        ) : null}

        {data ? (
          <ReportArea
            theme={tokens}
            mode={areaMode}
            textSize={textSize.value}
            className={`space-y-6 transition-opacity motion-reduce:transition-none ${loading || !fresh ? "opacity-60" : ""}`}
            aria-busy={loading || undefined}
            inert={!fresh || loading ? true : undefined}
          >
            {renderViews("tv")}
          </ReportArea>
        ) : null}
        </TvLayout>
      </EntryAnimationContext.Provider>
    );
  }

  return (
    <EntryAnimationContext.Provider value={entryKey}>
      <div>
      <Breadcrumbs
        back="/"
        items={[
          { label: t.nav.home, to: "/" },
          { label: localized(def, "title") },
        ]}
      />

      <PageHeader
        title={localized(def, "title")}
        subtitle={localized(def, "description") || undefined}
        actions={
          applied ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <AnalyticsAsk reportId={id} selection={{
                period: applied.period,
                from: applied.from,
                to: applied.to,
                compare: applied.compare,
                compare_from: applied.compareFrom,
                compare_to: applied.compareTo,
                filters: applied.filters,
              }} />
              <ReportActions
              activeFilters={activeCount}
              onOpenFilters={openFilters}
              onOpenParams={toggleParams}
              caption={ready ? t.reportParams.exportCaptionApplied : t.reportParams.exportCaptionLoading}
              actions={[
                {
                  id: "pdf",
                  label: t.reportActions.pdf,
                  icon: FileDown,
                  onClick: exportPdf,
                  show: def.pdf && query !== null,
                  loading: pdfBusy,
                },
                {
                  id: "csv",
                  label: t.reportActions.csv,
                  icon: FileDown,
                  onClick: exportCsv,
                  show: csvAvailable,
                },
                {
                  id: "share",
                  label: t.reportActions.share,
                  icon: Share2,
                  onClick: () => setSharePanel("share"),
                  show: user?.role === "admin" && !!dashCode,
                },
                {
                  id: "email",
                  label: t.reportActions.email,
                  icon: Mail,
                  onClick: () => setSharePanel("email"),
                  show: !!dashCode && emailAvailable,
                },
                {
                  id: "sends",
                  label: t.reportActions.sends,
                  icon: History,
                  onClick: () => setSharePanel("sends"),
                  show: !!dashCode && emailAvailable,
                },
                {
                  // Feature 065: the dashboard embedded in another site.
                  id: "widgets",
                  label: t.reportActions.widgets,
                  icon: Code,
                  onClick: () => setSharePanel("widgets"),
                  show: user?.role === "admin" && !!dashCode,
                },
                {
                  id: "schedules",
                  label: t.reportActions.schedules,
                  icon: CalendarClock,
                  onClick: () => setSharePanel("schedules"),
                  show: user?.role === "admin" && !!dashCode,
                },
                {
                  id: "mode",
                  label: areaMode === "dark" ? t.reportActions.modeLight : t.reportActions.modeDark,
                  icon: areaMode === "dark" ? Sun : Moon,
                  onClick: toggleMode,
                  show: true,
                },
                {
                  id: "tv",
                  label: t.reportActions.tv,
                  icon: Tv,
                  onClick: enterTv,
                  show: true,
                },
              ]}
              />
            </div>
          ) : undefined
        }
      />

      {applied ? (
        <div className="mb-5">
          <ReportMetaLine
            def={def}
            applied={applied}
            data={fresh ? data : null}
            onRemoveFilter={(filterId, value) => apply(withoutFilterValue(applied, filterId, value))}
            onRemoveAllFilters={(filterId) => {
              const filters = { ...applied.filters };
              delete filters[filterId];
              apply({ ...applied, filters });
            }}
            onClearAllFilters={clearFilters}
            onOpenFilters={openFilters}
            view={{
              theme: viewState.theme,
              mode: viewState.mode,
              declaredTheme: declaredPalette,
              onRemove: removeParameterChip,
            }}
          />
        </div>
      ) : null}

      {/* The report's own area paints from its theme and its mode: with `mode: dark` inside a
          light application the chrome stays as the viewer chose and only this block turns. */}
      <ReportArea theme={tokens} mode={areaMode} textSize={textSize.value}
                  className="mt-5 min-w-0 space-y-5">
          <AutoRefreshStatusLine status={autoStatus} lastAt={shownAt} />

          {pdfError ? <Alert tone="error">{pdfError}</Alert> : null}

          {error ? <Alert tone="error">{error}</Alert> : null}

          {fresh && data && isStale(data) ? (
            <Alert tone="warning">{staleText(data)}</Alert>
          ) : null}

          {loading && !data ? (
            <div
              role="status"
              className="flex justify-center py-12 text-accent"
            >
              <Spinner className="h-8 w-8" />
              <span className="sr-only">{t.common.loading}</span>
            </div>
          ) : null}

          {data ? (
            <div
              className={`space-y-5 transition-opacity motion-reduce:transition-none ${loading || !fresh ? "opacity-60" : ""}`}
              aria-busy={loading || undefined}
              inert={!fresh || loading ? true : undefined}
            >
              {renderViews("normal")}
            </div>
          ) : null}
      </ReportArea>

      {/* Feature 056: the maximised card, rendered from the same tree so it cannot drift. */}
      {maximizedId && data && def ? (
        <MaximizedCard
          id={maximizedId}
          data={data}
          def={def}
          csvBase={csvBase}
          params={layoutParams}
          crossFilter={crossFilter}
          onMaximize={maximize}
          onClose={closeMaximized}
          tableOpen={tableId === maximizedId}
          onToggleTable={setMaximizedMode}
          tableRemote={tableRemote}
          textSize={textSize.value}
          tableCompare={tableCompare}
          onTableCompareChange={setTableCompare}
        />
      ) : null}

      {/* Feature 064: the same table without a maximised card behind it. */}
      {tableCard && tableId ? (
        <CardDialog
          open
          title={t.reportParams.dataTable.title(tableCard.title)}
          textSize={textSize.value}
          onClose={closeTable}
          period={t.reportParams.periodLabels[data!.selection.period] ?? data!.selection.period}
          comparison={data!.selection.previous && data!.selection.compare !== "none"
            ? t.reportParams.compareLabels[data!.selection.compare] : undefined}
          filters={Object.entries(data!.filters ?? {})
            .flatMap(([field, values]) => values.map((value) => `${field}: ${value}`))}
        >
          <ErrorBoundary scope="dialog">
          {tableRemote(tableId) ? (
            <RemoteDataTable
              remote={tableRemote(tableId)!}
              options={{ component: tableCard.component, def: def!, shares: undefined }}
              currency={def!.currency}
              crossFilter={cardCrossFilter(crossFilter, tableId)}
              tableCompare={tableCompare}
              onTableCompareChange={setTableCompare}
            />
          ) : (
            <CardDataTable
              view={tableCard.view}
              options={{
                component: tableCard.component,
                def: def!,
                filters: crossFilter?.filters,
                trend: (metric) => data!.views.find(
                  (view): view is Extract<ViewPayload, { type: "trend" }> =>
                    view.type === "trend" && view.metric === metric),
              }}
              currency={def!.currency}
              crossFilter={cardCrossFilter(crossFilter, tableId)}
              comparison={data!.selection.previous && data!.selection.compare !== "none"
                ? { mode: data!.selection.compare, previous: data!.selection.previous } : undefined}
              tableCompare={tableCompare}
              onTableCompareChange={setTableCompare}
              />
          )}
          </ErrorBoundary>
        </CardDialog>
      ) : null}

      <ReportSheet
        open={panel !== null}
        title={t.reportActions.filters(activeCount)}
        onClose={closePanel}
        tabs={[
          { id: "filters", label: t.reportSheet.tabs.filters },
          { id: "params", label: t.reportSheet.tabs.params },
        ]}
        tab={panel ?? "filters"}
        onTabChange={(id) => setPanel(id as "filters" | "params")}
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" block onClick={clearAll}>
              {t.reportSheet.clear}
            </Button>
            <Button variant="primary" block onClick={closePanel}>
              {t.reportSheet.done}
            </Button>
          </div>
        }
      >
        {applied && panel === "filters" ? (
          <ParamsForm
            def={def}
            applied={applied}
            onApply={apply}
            loadOptions={loadOptions}
            live
            section="filters"
            className="space-y-5"
          >
            {unknownFilters.length > 0 ? (
              <Alert tone="info">{t.reportSheet.unknownFilter}</Alert>
            ) : null}
          </ParamsForm>
        ) : null}
        {applied && panel === "params" ? (
          <ReportParamsPanel
            def={def}
            applied={applied}
            onApply={apply}
            loadOptions={loadOptions}
            refresh={{
              mode: storedMode,
              onChange: setStoredMode,
              cacheSeconds: def.direct?.cache_seconds,
            }}
            palette={{
              value: viewState.theme,
              onChange: (preset) => setView({ theme: preset }),
            }}
            themeMode={
              declaredTheme
                ? { value: viewState.mode, onChange: (mode) => setView({ mode }) }
                : undefined
            }
            mode={areaMode}
            textSize={{
              value: textSize.choice,
              resolved: textSize.value,
              onChange: textSize.set,
            }}
          />
        ) : null}
      </ReportSheet>

      {!tv ? <VoiceButton voice={voice} /> : null}

      <View
        open={sharePanel === "share"}
        title={t.sharing.shareTitle}
        onClose={() => setSharePanel(null)}
      >
        {sharePanel === "share" && dashCode ? (
          <ShareLinksPanel code={dashCode} />
        ) : null}
      </View>

      <View
        open={sharePanel === "email"}
        title={t.sharing.email.emailTitle}
        onClose={() => setSharePanel(null)}
      >
        {sharePanel === "email" && dashCode ? (
          <EmailSendPanel
            code={dashCode}
            dashboardName={localized(def, "title")}
            selection={applied}
            pdfAvailable={!!def.pdf}
            isAdmin={user?.role === "admin"}
          />
        ) : null}
      </View>

      <View
        open={sharePanel === "sends"}
        title={t.sharing.email.sends}
        onClose={() => setSharePanel(null)}
      >
        {sharePanel === "sends" && dashCode ? <SendHistoryPanel code={dashCode} /> : null}
      </View>

      <View
        open={sharePanel === "widgets"}
        title={t.widgets.panelTitle}
        onClose={() => setSharePanel(null)}
      >
        {sharePanel === "widgets" && dashCode ? (
          <WidgetsPanel code={dashCode} />
        ) : null}
      </View>

      <View
        open={sharePanel === "schedules"}
        title={t.sharing.schedules.schedulesTitle}
        onClose={() => setSharePanel(null)}
      >
        {sharePanel === "schedules" && dashCode ? (
          <SubscriptionsPanel code={dashCode} def={def} />
        ) : null}
      </View>
      </div>
    </EntryAnimationContext.Provider>
  );
}

/** The view a maximised card draws, whichever kind of card it is. */
function maximizedView(id: string, data: ReportData, def: ReportDefinition) {
  if (id.startsWith(VIEW_CARD_PREFIX)) return data.views[Number(id.slice(VIEW_CARD_PREFIX.length))];
  const component = (def.layout?.web?.components ?? []).find((entry) => entry.id === id);
  return component?.view ? data.views.find((view) => view.id === component.view) : undefined;
}

/** Feature 064: the view, component and title behind a `?tabla=` id. */
function tableEntry(
  id: string,
  data: ReportData,
  def: ReportDefinition,
  crossFilter?: CrossFilterState,
): { view: ViewPayload; component?: WebComponent; title: string } | null {
  const t = liveT;
  if (def.interactions?.data_table === false) return null;
  if (id.startsWith(VIEW_CARD_PREFIX)) {
    const view = data.views[Number(id.slice(VIEW_CARD_PREFIX.length))];
    if (!view || view.error || view.empty) return null;
    const title = ("title" in view && localized(view as { title?: string }, "title"))
      || (view.type === "ranking" ? localized(view, "label") : undefined)
      || t.reportParams.detailTitle;
    return { view: sourceView(view, data, crossFilter), title };
  }
  const component = (def.layout?.web?.components ?? []).find((entry) => entry.id === id);
  if (!component || component.data_table === false) return null;
  const base = component.view ? data.views.find((view) => view.id === component.view) : undefined;
  if (!base || base.error || base.empty) return null;
  return {
    view: componentView(component, base, data, crossFilter),
    component,
    title: cardTitle(def, id, base as { title?: string }) ?? t.reportParams.detailTitle,
  };
}

/**
 * Feature 056: one card at the viewport's size.
 *
 * The same tree is rendered again (a layout component through `LayoutRenderer`, a default view
 * through `SingleView`), so a maximised card cannot show something the dashboard does not. The
 * arrows walk the dashboard's cards; the CSV is the view's own export; the PNG is the drawing.
 */
function MaximizedCard({ id, data, def, csvBase, params, crossFilter, onMaximize, onClose,
                        tableOpen, onToggleTable, tableRemote, textSize, tableCompare,
                        onTableCompareChange }: {
  id: string;
  data: ReportData;
  def: ReportDefinition;
  csvBase?: string;
  params?: LayoutParamsWiring;
  crossFilter?: CrossFilterState;
  onMaximize: (id: string, replace?: boolean) => void;
  onClose: () => void;
  tableOpen: boolean;
  onToggleTable: (mode: "chart" | "table") => void;
  /** Feature 067: the paged table source of a ranking/table view (`null` keeps feature 064's). */
  tableRemote: (id: string) => TableRemote | null;
  textSize?: TextSize;
  tableCompare: boolean;
  onTableCompareChange: (enabled: boolean) => void;
}) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const byView = id.startsWith(VIEW_CARD_PREFIX);
  const index = byView ? Number(id.slice(VIEW_CARD_PREFIX.length)) : -1;
  const component = byView
    ? undefined
    : (def.layout?.web?.components ?? []).find((entry) => entry.id === id);
  const cards = byView
    ? data.views.map((_, position) => `${VIEW_CARD_PREFIX}${position}`)
    : (def.layout?.web?.components ?? [])
        .filter((entry) => entry.type !== "text" && entry.type !== "filters"
          && entry.type !== "spacer")
        .map((entry) => entry.id);
  const position = cards.indexOf(id);
  const view = maximizedView(id, data, def);
  const tablePayload = tableOpen ? tableEntry(id, data, def, crossFilter)?.view ?? view : view;
  const remote = tableOpen ? tableRemote(id) : null;
  const table = view ? viewCsvTable(view) : null;
  // Feature 063b: a click inside the dialog credits the card it is showing.
  const scopedCrossFilter = cardCrossFilter(crossFilter, id);
  const title = byView
    ? (view && "title" in view ? localized(view as { title?: string }, "title") : undefined)
      ?? t.reportParams.detailTitle
    : (cardTitle(def, id, view as { title?: string } | undefined) ?? t.reportParams.detailTitle);

  // Feature 056b: moving between cards replaces the history entry, so Back closes the dialog
  // instead of stepping through it.
  const go = (step: -1 | 1) => {
    const target = cards[position + step];
    if (target) onMaximize(target, true);
  };

  return (
    <CardDialog
      open
      title={title}
      textSize={textSize}
      onClose={onClose}
      onPrevious={position > 0 ? () => go(-1) : undefined}
      onNext={position >= 0 && position < cards.length - 1 ? () => go(1) : undefined}
      onDownloadPng={() => downloadCardPng(frame.current, title)}
      onDownloadCsv={table && !tableOpen
        ? () => downloadCsv(
            csvBase ? csvFileName(`${csvBase}-${table.title}`) : csvFileName(table.title),
            toCsv(table.columns, table.rows))
        : undefined}
      mode={tableOpen ? "table" : "chart"}
      onModeChange={onToggleTable}
      period={t.reportParams.periodLabels[data.selection.period] ?? data.selection.period}
      comparison={data.selection.previous && data.selection.compare !== "none"
        ? t.reportParams.compareLabels[data.selection.compare] : undefined}
      filters={Object.entries(data.filters ?? {})
        .flatMap(([field, values]) => values.map((value) => `${field}: ${value}`))}
    >
      <ErrorBoundary scope="dialog">
      {/* Feature 056b: the frame is the height the chart measures, and the card is told it is the
          dialog's: one card across the whole width, no own title, no menu. */}
      <div ref={frame} className="flex h-full min-h-0 flex-col">
        {tableOpen && remote ? (
          <RemoteDataTable remote={remote} options={{ component, def }}
                           currency={def.currency} crossFilter={scopedCrossFilter}
                           tableCompare={tableCompare}
                           onTableCompareChange={onTableCompareChange} />
        ) : tableOpen && tablePayload ? (
          <CardDataTable
            view={tablePayload}
            options={{
              component,
              def,
              filters: crossFilter?.filters,
              trend: (metric) => data.views.find(
                (entry): entry is Extract<ViewPayload, { type: "trend" }> =>
                  entry.type === "trend" && entry.metric === metric),
            }}
            currency={def.currency}
            crossFilter={scopedCrossFilter}
            comparison={data.selection.previous && data.selection.compare !== "none"
              ? { mode: data.selection.compare, previous: data.selection.previous } : undefined}
            tableCompare={tableCompare}
            onTableCompareChange={onTableCompareChange}
          />
        ) : byView ? (
          <SingleView index={index} data={data} def={def} csvBase={csvBase} params={params}
                      crossFilter={crossFilter} />
        ) : def.layout?.web && component ? (
          <LayoutRenderer
            layout={{ ...def.layout.web, gutter: "md", components: [{ ...component, span: 12 }] }}
            data={data}
            def={def}
            csvBase={csvBase}
            params={params}
            crossFilter={crossFilter}
            fill
            maximized
          />
        ) : null}
      </div>
      </ErrorBoundary>
    </CardDialog>
  );
}
