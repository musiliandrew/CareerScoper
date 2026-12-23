"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AppLayout from "@/components/AppLayout";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { API_ENDPOINTS, safeJsonParse } from "@/lib/api";
import {
  Activity,
  Database,
  Terminal,
  Server,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  CircleSlash,
  Search,
  Layers,
  Building2,
  Newspaper,
  Calendar,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  Zap,
  X
} from "lucide-react";

interface PipelineItem {
  name: string;
  display_name: string;
  category: string;
  tier: string;
  is_active: boolean;
  health_score: number;
  status_health: "healthy" | "degraded" | "stale" | "idle";
  total_jobs: number;
  jobs_24h_created: number;
  jobs_24h_updated: number;
  jobs_24h_fed: number;
  runs_24h: number;
  errors_24h: number;
  last_run_at: string | null;
  last_status: string | null;
  last_duration_seconds: number | null;
  last_run_created?: number;
  last_run_updated?: number;
  sources_count?: number;
}

interface DomainPipeline {
  name: string;
  display_name: string;
  category: string;
  total_items: number;
  items_24h_new: number;
  items_24h_updated: number;
  monitoring_jobs?: number;
  last_activity_at: string | null;
  status_health: string;
}

interface GenericSource {
  name: string;
  total_jobs: number;
  jobs_24h_created: number;
  jobs_24h_updated: number;
  last_run_at: string | null;
}

interface RunLog {
  id: string;
  source: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  duration_seconds: number | null;
  jobs_created: number;
  jobs_updated: number;
  jobs_skipped: number;
  errors_count: number;
  error_details?: unknown;
}

interface HourlyPoint {
  hour: string;
  label: string;
  created: number;
  updated: number;
}

interface ServiceHealth {
  name: string;
  label: string;
  url: string;
  status: "healthy" | "degraded" | "down" | "unconfigured";
  http_code: number | null;
  latency_ms: number | null;
  error?: string;
}

interface MonitorResponse {
  summary: {
    generated_at: string;
    jobs_total: number;
    jobs_active: number;
    jobs_24h_created: number;
    jobs_24h_updated: number;
    runs_24h: number;
    errors_24h: number;
    healthy_pipelines: number;
    total_pipelines: number;
    last_ingestion_at: string | null;
    companies_total: number;
    companies_24h_updated: number;
    news_total: number;
    events_total: number;
  };
  pipelines: PipelineItem[];
  domain_pipelines: DomainPipeline[];
  generic_ats_sources: GenericSource[];
  recent_runs: RunLog[];
  hourly_24h: HourlyPoint[];
  services: ServiceHealth[];
}

function formatRelative(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ${diffMin % 60}m ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function HealthBadge({ status }: { status: string }) {
  if (status === "healthy") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981]/10 text-[#059669] border border-[#10B981]/25">
        <CheckCircle2 className="w-3 h-3" />
        Working
      </span>
    );
  }
  if (status === "degraded") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F59E0B]/10 text-[#D97706] border border-[#F59E0B]/25">
        <AlertTriangle className="w-3 h-3" />
        Degraded
      </span>
    );
  }
  if (status === "down") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EF4444]/10 text-[#DC2626] border border-[#EF4444]/25">
        <AlertTriangle className="w-3 h-3" />
        Down
      </span>
    );
  }
  if (status === "stale") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#64748B]/10 text-[#475569] border border-[#CBD5E1]">
        <Clock className="w-3 h-3" />
        Stale (&gt;24h)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F1F5F9] text-[#94A3B8] border border-[#E2E8F0]">
      <CircleSlash className="w-3 h-3" />
      Idle
    </span>
  );
}

function CategoryPill({ category }: { category: string }) {
  const labels: Record<string, string> = {
    job_api: "Job API",
    github: "GitHub",
    ats: "ATS",
    search: "Search / Social",
    events: "Events",
  };
  return (
    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono-code font-semibold bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
      {labels[category] || category}
    </span>
  );
}

function MonitorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isLoading: authLoading } = useRequireAuth(true);

  const tabParam = searchParams.get("tab") || "pipelines";
  const activeTab = ["pipelines", "runs", "services"].includes(tabParam) ? tabParam : "pipelines";

  const [data, setData] = useState<MonitorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [pipelineSearch, setPipelineSearch] = useState<string>("");
  const [showGenericAts, setShowGenericAts] = useState<boolean>(false);

  const [runSourceFilter, setRunSourceFilter] = useState<string>("all");
  const [runStatusFilter, setRunStatusFilter] = useState<string>("all");

  const [runningTargets, setRunningTargets] = useState<Record<string, boolean>>({});
  const [triggerBanner, setTriggerBanner] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const fetchMonitor = useCallback(async (includeServices: boolean, isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const qs = includeServices ? "?check_services=1" : "";
      const res = await fetch(`${API_ENDPOINTS.djangoApi}/jobs/monitor/${qs}`, {
        credentials: "include",
      });
      const json = await safeJsonParse(res);
      if (!res.ok) {
        throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      }
      setData(json as MonitorResponse);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load monitor data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    fetchMonitor(activeTab === "services");
  }, [authLoading, activeTab, fetchMonitor]);

  const setTab = (tab: string) => {
    router.push(`/monitor?tab=${tab}`);
  };

  const inspectPipelineLogs = (sourceName: string) => {
    setRunSourceFilter(sourceName);
    setTab("runs");
  };

  const triggerPipeline = async (
    targetType: "source" | "tier",
    name: string,
    label?: string
  ) => {
    const key = `${targetType}:${name}`;
    setRunningTargets((prev) => ({ ...prev, [key]: true }));
    setTriggerBanner({
      type: "info",
      text: `Fetching ${label || name} in real time...`,
    });

    try {
      const res = await fetch(`${API_ENDPOINTS.djangoApi}/jobs/monitor/trigger/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ target_type: targetType, name }),
      });
      const json = await safeJsonParse(res);
      if (!res.ok) {
        throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      }

      if (targetType === "tier") {
        const queued = json?.tasks_queued ?? json?.sources_evaluated ?? 0;
        setTriggerBanner({
          type: "success",
          text: `Triggered ${name.toUpperCase()} tier — queued ${queued} pipelines. Refreshing stats...`,
        });
        // Auto-refresh twice as Pub/Sub workers ingest results
        setTimeout(() => fetchMonitor(activeTab === "services"), 4000);
        setTimeout(() => fetchMonitor(activeTab === "services"), 12000);
      } else if (json?.mode === "background" || json?.status === "started" || json?.status === "running") {
        setTriggerBanner({
          type: "success",
          text: json?.message || `Started ${label || name} in background. Refreshing live counts...`,
        });
        setTimeout(() => fetchMonitor(activeTab === "services"), 5000);
        setTimeout(() => fetchMonitor(activeTab === "services"), 15000);
      } else {
        const r = json?.result || {};
        const created = typeof r.created === "number" ? r.created : null;
        const updated = typeof r.updated === "number" ? r.updated : null;
        const dur = json?.duration_seconds != null ? ` in ${json.duration_seconds}s` : "";
        const counts =
          created !== null || updated !== null
            ? ` (+${created ?? 0} new, ${updated ?? 0} updated)`
            : "";
        setTriggerBanner({
          type: "success",
          text: `${label || name} fetched live${dur}${counts}.`,
        });
        await fetchMonitor(activeTab === "services");
      }
    } catch (err: unknown) {
      setTriggerBanner({
        type: "error",
        text: `Failed to trigger ${label || name}: ${
          err instanceof Error ? err.message : "Unknown error"
        }`,
      });
    } finally {
      setRunningTargets((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  if (authLoading || (loading && !data)) {
    return (
      <AppLayout>
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-[#64748B]">
          <Loader2 className="w-7 h-7 animate-spin text-[#0891B2]" />
          <p className="text-xs font-mono-code">Loading pipeline telemetry...</p>
        </div>
      </AppLayout>
    );
  }

  const summary = data?.summary;
  const pipelines = data?.pipelines || [];
  const domainPipelines = data?.domain_pipelines || [];
  const genericSources = data?.generic_ats_sources || [];
  const recentRuns = data?.recent_runs || [];
  const hourly = data?.hourly_24h || [];
  const services = data?.services || [];

  const filteredPipelines = pipelines.filter((p) => {
    if (categoryFilter !== "all" && p.category !== categoryFilter) return false;
    if (pipelineSearch.trim()) {
      const q = pipelineSearch.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.display_name.toLowerCase().includes(q);
    }
    return true;
  });

  const uniqueRunSources = Array.from(new Set(recentRuns.map((r) => r.source))).sort();
  const filteredRuns = recentRuns.filter((r) => {
    if (runSourceFilter !== "all" && r.source !== runSourceFilter) return false;
    if (runStatusFilter === "errors" && r.errors_count === 0 && r.status === "completed") return false;
    if (runStatusFilter === "completed" && r.status !== "completed") return false;
    return true;
  });

  const maxHourly = Math.max(1, ...hourly.map((h) => Math.max(h.updated, h.created)));

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#0891B2]/10 text-[#0891B2] text-[11px] font-mono-code font-bold mb-2">
              <Activity className="w-3.5 h-3.5" />
              LIVE TELEMETRY
            </div>
            <h1 className="text-2xl font-extrabold text-[#0F172A] tracking-tight">
              Monitor &amp; Ingestion Pipelines
            </h1>
            <p className="text-xs text-[#64748B] mt-1">
              Last ingestion activity:{" "}
              <span className="font-mono-code font-semibold text-[#0F172A]">
                {formatRelative(summary?.last_ingestion_at || null)}
              </span>
              {summary?.last_ingestion_at && (
                <span className="text-[#94A3B8]"> ({formatDateTime(summary.last_ingestion_at)})</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              onClick={() => triggerPipeline("tier", "hot", "Hot Tier (Job APIs)")}
              disabled={Boolean(runningTargets["tier:hot"])}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0891B2] hover:bg-[#0E7490] text-xs font-bold text-white shadow-2xs transition-all cursor-pointer disabled:opacity-60"
            >
              {runningTargets["tier:hot"] ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              Run Hot Tier
            </button>

            <button
              onClick={() => triggerPipeline("tier", "warm", "Warm Tier (ATS, GitHub & News)")}
              disabled={Boolean(runningTargets["tier:warm"])}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-xs font-bold text-white shadow-2xs transition-all cursor-pointer disabled:opacity-60"
            >
              {runningTargets["tier:warm"] ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              Run Warm Tier
            </button>

            <button
              onClick={() => fetchMonitor(activeTab === "services", true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#0891B2] text-xs font-bold text-[#0F172A] shadow-2xs transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#0891B2] ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {triggerBanner && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              triggerBanner.type === "success"
                ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
                : triggerBanner.type === "error"
                ? "bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]"
                : "bg-[#ECFEFF] border-[#A5F3FC] text-[#155E75]"
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {triggerBanner.type === "info" ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : triggerBanner.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{triggerBanner.text}</span>
            </div>
            <button
              onClick={() => setTriggerBanner(null)}
              className="p-1 hover:opacity-70 cursor-pointer"
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Top KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-mono-code uppercase text-[#64748B] font-semibold">
              Jobs Fed (Last 24h)
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-[#0F172A] font-mono-code">
                {(summary?.jobs_24h_updated || 0).toLocaleString()}
              </span>
              <span className="text-xs font-mono-code font-bold text-[#059669] bg-[#10B981]/10 px-2 py-0.5 rounded-full">
                +{(summary?.jobs_24h_created || 0).toLocaleString()} new
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[#94A3B8]">
              Unique jobs created or refreshed in 24h
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-mono-code uppercase text-[#64748B] font-semibold">
              Working Pipelines (24h)
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-[#0F172A] font-mono-code">
                {summary?.healthy_pipelines || 0}
              </span>
              <span className="text-xs font-mono-code text-[#64748B]">
                / {summary?.total_pipelines || 0} sources
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[#94A3B8]">
              Pipelines with clean runs in the last 24h
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-mono-code uppercase text-[#64748B] font-semibold">
              Collection Runs (24h)
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-[#0F172A] font-mono-code">
                {(summary?.runs_24h || 0).toLocaleString()}
              </span>
              <span
                className={`text-xs font-mono-code font-bold px-2 py-0.5 rounded-full ${
                  (summary?.errors_24h || 0) > 0
                    ? "bg-[#EF4444]/10 text-[#DC2626]"
                    : "bg-[#10B981]/10 text-[#059669]"
                }`}
              >
                {summary?.errors_24h || 0} errors
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[#94A3B8]">
              Scheduled &amp; worker scraper executions
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-2xs">
            <div className="text-[11px] font-mono-code uppercase text-[#64748B] font-semibold">
              Total Indexed Data
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-[#0F172A] font-mono-code">
                {(summary?.jobs_total || 0).toLocaleString()}
              </span>
              <span className="text-xs font-mono-code text-[#64748B]">jobs</span>
            </div>
            <div className="mt-1 text-[11px] text-[#94A3B8]">
              {(summary?.companies_total || 0).toLocaleString()} companies (+{summary?.companies_24h_updated || 0} updated 24h)
            </div>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3">
          {[
            { id: "pipelines", label: "Ingestion Pipelines", icon: Database },
            { id: "runs", label: "Recent Runs & Logs", icon: Terminal },
            { id: "services", label: "System Health", icon: Server },
          ].map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? "bg-[#0891B2] text-white shadow-xs"
                    : "bg-white text-[#475569] border border-[#E2E8F0] hover:bg-[#F8FAFC]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: INGESTION PIPELINES */}
        {activeTab === "pipelines" && (
          <div className="space-y-6">
            {/* 24h Hourly Ingestion Bar Chart */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">24-Hour Job Feed Activity (UTC)</h2>
                  <p className="text-[11px] text-[#64748B]">
                    Hourly volume of jobs fed into PostgreSQL across all ingestion sources
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px] font-mono-code">
                  <span className="inline-flex items-center gap-1.5 text-[#0891B2]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0891B2]" />
                    New Jobs
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#CBD5E1]" />
                    Refreshed / Updated
                  </span>
                </div>
              </div>

              <div className="h-32 flex items-end gap-1.5 pt-2">
                {hourly.map((slot) => {
                  const totalH = Math.max(slot.updated, slot.created);
                  const totalPct = totalH > 0 ? Math.max(6, Math.round((totalH / maxHourly) * 100)) : 2;
                  const newPct = slot.created > 0 ? Math.max(6, Math.round((slot.created / maxHourly) * 100)) : 0;
                  return (
                    <div
                      key={slot.hour}
                      className="flex-1 flex flex-col items-center h-full justify-end group relative"
                      title={`${slot.label} UTC — New: ${slot.created}, Updated: ${slot.updated}`}
                    >
                      <div className="w-full relative flex flex-col justify-end h-full">
                        <div
                          className="w-full rounded-t-sm bg-[#E2E8F0] group-hover:bg-[#CBD5E1] transition-all relative overflow-hidden"
                          style={{ height: `${totalPct}%` }}
                        >
                          {newPct > 0 && (
                            <div
                              className="w-full bg-[#0891B2] absolute bottom-0 left-0 right-0"
                              style={{ height: `${Math.min(100, Math.round((newPct / totalPct) * 100))}%` }}
                            />
                          )}
                        </div>
                      </div>
                      <span className="text-[9px] font-mono-code text-[#94A3B8] mt-1 hidden md:block">
                        {slot.label.slice(0, 2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: "All Pipelines" },
                  { id: "job_api", label: "Job APIs" },
                  { id: "github", label: "GitHub" },
                  { id: "ats", label: "ATS" },
                  { id: "search", label: "Search / Social" },
                  { id: "events", label: "Events" },
                ].map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCategoryFilter(c.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      categoryFilter === c.id
                        ? "bg-[#0F172A] text-white"
                        : "bg-white border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pipelineSearch}
                  onChange={(e) => setPipelineSearch(e.target.value)}
                  placeholder="Filter pipelines..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0891B2]"
                />
              </div>
            </div>

            {/* Job Pipelines Table */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-mono-code uppercase text-[#64748B]">
                      <th className="py-3 px-4">Pipeline</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Fed (Last 24h)</th>
                      <th className="py-3 px-4 text-right">New (24h)</th>
                      <th className="py-3 px-4 text-right">Runs (24h)</th>
                      <th className="py-3 px-4 text-right">Total Jobs</th>
                      <th className="py-3 px-4">Last Worked</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-xs">
                    {filteredPipelines.map((p) => {
                      const isRunning = Boolean(runningTargets[`source:${p.name}`]);
                      const canTrigger = p.name !== "eventbrite";
                      return (
                      <tr key={p.name} className="hover:bg-[#F8FAFC]/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#0F172A]">{p.display_name}</span>
                            <CategoryPill category={p.category} />
                            {p.sources_count ? (
                              <span className="text-[10px] font-mono-code text-[#64748B]">
                                ({p.sources_count} sites)
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[10px] font-mono-code text-[#94A3B8] mt-0.5">
                            {p.name} · tier: {p.tier}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <HealthBadge status={p.status_health} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono-code font-bold text-[#0F172A]">
                          {p.jobs_24h_fed.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-code">
                          {p.jobs_24h_created > 0 ? (
                            <span className="text-[#059669] font-bold">
                              +{p.jobs_24h_created.toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-[#94A3B8]">0</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-code text-[#475569]">
                          {p.runs_24h}
                          {p.errors_24h > 0 && (
                            <span className="ml-1.5 text-[10px] text-[#DC2626] font-bold">
                              ({p.errors_24h} err)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-code text-[#475569]">
                          {p.total_jobs.toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono-code text-[11px] font-semibold text-[#0F172A]">
                            {formatRelative(p.last_run_at)}
                          </div>
                          <div className="text-[10px] text-[#94A3B8]">
                            {formatDateTime(p.last_run_at)}
                            {p.last_duration_seconds != null ? ` · ${p.last_duration_seconds}s` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {canTrigger && (
                              <button
                                onClick={() => triggerPipeline("source", p.name, p.display_name)}
                                disabled={isRunning}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0891B2]/10 hover:bg-[#0891B2] text-[#0891B2] hover:text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                                title={`Fetch ${p.display_name} now`}
                              >
                                {isRunning ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Play className="w-3 h-3" />
                                )}
                                {isRunning ? "Running" : "Run"}
                              </button>
                            )}
                            {p.name !== "generic_ats_scrapers" ? (
                              <button
                                onClick={() => inspectPipelineLogs(p.name)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#64748B] hover:text-[#0891B2] cursor-pointer"
                              >
                                Logs
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                onClick={() => setShowGenericAts((v) => !v)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#64748B] hover:text-[#0891B2] cursor-pointer"
                              >
                                {showGenericAts ? "Hide" : "Sites"}
                                {showGenericAts ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Expandable Generic Company Career Scrapers */}
            {showGenericAts && genericSources.length > 0 && (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#0891B2]" />
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Top Company Career Scrapers (Generic ATS)
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono-code text-[#64748B]">
                    Showing top {genericSources.length} by job volume
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {genericSources.map((g) => (
                    <div
                      key={g.name}
                      className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0F172A] truncate">{g.name}</div>
                        <div className="text-[10px] font-mono-code text-[#64748B]">
                          24h: +{g.jobs_24h_created} new / {g.jobs_24h_updated} upd
                        </div>
                      </div>
                      <span className="text-xs font-mono-code font-bold text-[#0891B2] shrink-0">
                        {g.total_jobs}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Other Ingestion Pipelines (Companies, News, Events) */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#0F172A]">
                Companies, News &amp; Events Pipelines
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {domainPipelines.map((dp) => {
                  const Icon =
                    dp.category === "companies"
                      ? Building2
                      : dp.category === "news"
                      ? Newspaper
                      : Calendar;
                  return (
                    <div
                      key={dp.name}
                      className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-2xs space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4 text-[#0891B2]" />
                          <span className="text-xs font-bold text-[#0F172A]">{dp.display_name}</span>
                        </div>
                        <HealthBadge status={dp.status_health} />
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                          <div className="text-[10px] font-mono-code text-[#64748B] uppercase">
                            Fed (24h)
                          </div>
                          <div className="text-base font-extrabold font-mono-code text-[#0F172A] mt-0.5">
                            {dp.items_24h_updated.toLocaleString()}
                            {dp.items_24h_new > 0 && (
                              <span className="text-[10px] text-[#059669] ml-1">
                                (+{dp.items_24h_new})
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                          <div className="text-[10px] font-mono-code text-[#64748B] uppercase">
                            Total
                          </div>
                          <div className="text-base font-extrabold font-mono-code text-[#0F172A] mt-0.5">
                            {dp.total_items.toLocaleString()}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <div className="text-[10px] font-mono-code text-[#94A3B8]">
                          Last activity: {formatRelative(dp.last_activity_at)}
                        </div>
                        {dp.category !== "events" && (
                          <button
                            onClick={() => triggerPipeline("source", dp.name, dp.display_name)}
                            disabled={Boolean(runningTargets[`source:${dp.name}`])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0891B2]/10 hover:bg-[#0891B2] text-[#0891B2] hover:text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            {runningTargets[`source:${dp.name}`] ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                            {runningTargets[`source:${dp.name}`] ? "Running" : "Run Now"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: RECENT RUNS & LOGS */}
        {activeTab === "runs" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={runSourceFilter}
                  onChange={(e) => setRunSourceFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg font-semibold text-[#0F172A]"
                >
                  <option value="all">All Sources ({recentRuns.length})</option>
                  {uniqueRunSources.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>

                <select
                  value={runStatusFilter}
                  onChange={(e) => setRunStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg font-semibold text-[#0F172A]"
                >
                  <option value="all">All Statuses</option>
                  <option value="completed">Completed</option>
                  <option value="errors">With Errors</option>
                </select>
              </div>
              <span className="text-[11px] font-mono-code text-[#64748B]">
                Showing {filteredRuns.length} most recent runs
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-mono-code uppercase text-[#64748B]">
                      <th className="py-3 px-4">Source</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Completed At</th>
                      <th className="py-3 px-4 text-right">Duration</th>
                      <th className="py-3 px-4 text-right">Created</th>
                      <th className="py-3 px-4 text-right">Updated</th>
                      <th className="py-3 px-4 text-right">Skipped</th>
                      <th className="py-3 px-4 text-right">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-xs font-mono-code">
                    {filteredRuns.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-[#94A3B8]">
                          No collection runs match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredRuns.map((run) => (
                        <tr key={run.id} className="hover:bg-[#F8FAFC]/80">
                          <td className="py-2.5 px-4 font-sans font-bold text-[#0F172A]">
                            {run.source}
                          </td>
                          <td className="py-2.5 px-4 font-sans">
                            <HealthBadge
                              status={
                                run.errors_count > 0
                                  ? "degraded"
                                  : run.status === "completed"
                                  ? "healthy"
                                  : "stale"
                              }
                            />
                          </td>
                          <td className="py-2.5 px-4 text-[11px] text-[#475569]">
                            <div>{formatRelative(run.completed_at || run.started_at)}</div>
                            <div className="text-[10px] text-[#94A3B8]">
                              {formatDateTime(run.completed_at || run.started_at)}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right text-[#475569]">
                            {run.duration_seconds != null ? `${run.duration_seconds}s` : "—"}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-[#059669]">
                            +{run.jobs_created}
                          </td>
                          <td className="py-2.5 px-4 text-right text-[#0F172A]">
                            {run.jobs_updated}
                          </td>
                          <td className="py-2.5 px-4 text-right text-[#94A3B8]">
                            {run.jobs_skipped}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-bold ${
                              run.errors_count > 0 ? "text-[#DC2626]" : "text-[#94A3B8]"
                            }`}
                          >
                            {run.errors_count}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SYSTEM HEALTH */}
        {activeTab === "services" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#64748B]">
                Live health probes across all 6 Google Cloud Run microservices (`careerscope-476813`).
              </p>
              <button
                onClick={() => fetchMonitor(true, true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0891B2]/10 text-[#0891B2] text-xs font-bold hover:bg-[#0891B2]/20 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Re-probe Services
              </button>
            </div>

            {services.length === 0 ? (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center text-xs text-[#64748B]">
                <Loader2 className="w-5 h-5 animate-spin text-[#0891B2] mx-auto mb-2" />
                Probing Cloud Run microservices...
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {services.map((svc) => (
                  <div
                    key={svc.name}
                    className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#0F172A]">{svc.label}</div>
                        <div className="text-[10px] font-mono-code text-[#64748B] mt-0.5">
                          {svc.name}
                        </div>
                      </div>
                      <HealthBadge status={svc.status} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono-code pt-2 border-t border-[#E2E8F0]">
                      <span className="text-[#64748B]">
                        HTTP {svc.http_code ?? "ERR"}
                      </span>
                      <span className="font-bold text-[#0F172A]">
                        {svc.latency_ms != null ? `${svc.latency_ms} ms` : "—"}
                      </span>
                    </div>
                    {svc.error && (
                      <div className="text-[10px] font-mono-code text-[#DC2626] truncate">
                        {svc.error}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}

export default function MonitorPage() {
  return (
    <Suspense
      fallback={
        <AppLayout>
          <div className="min-h-[60vh] flex items-center justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#0891B2]" />
          </div>
        </AppLayout>
      }
    >
      <MonitorContent />
    </Suspense>
  );
}
