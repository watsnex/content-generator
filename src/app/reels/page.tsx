"use client";

import { useEffect, useRef, useState } from "react";
import { Nav } from "@/components/Nav";
import { logHistoryEntry, getHistoryEntries, deleteHistoryEntry, type HistoryEntry } from "@/lib/history";
import { isValidCaptionsResult as isValidCaptionsResultShape } from "@/lib/resultShapes";

interface CaptionsResult {
  clipTopic: string;
  guestName: string | null;
  guestCompany: string | null;
  captionVariants: { style: string; caption: string }[];
  hashtags: string[];
}

/**
 * Guards against a stale localStorage entry saved by an older version of the app
 * that predates a schema change — rendering an incompatible shape could throw and
 * crash the page. If the cached shape doesn't match what the current UI expects,
 * treat it as unreopenable rather than risk a crash.
 */
function isValidCaptionsResult(data: unknown): data is CaptionsResult {
  return isValidCaptionsResultShape(data);
}

function getReelEntries(): HistoryEntry[] {
  return getHistoryEntries().filter((e) => e.kind === "reel");
}

function formatSavedAt(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
    >
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-800">{label}</label>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-brand";

function TrashIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4">
      <path
        d="M4 6h12M8 6V4.5A1.5 1.5 0 0 1 9.5 3h1A1.5 1.5 0 0 1 12 4.5V6m2 0 -.6 9.2a1.5 1.5 0 0 1-1.5 1.4H6.1a1.5 1.5 0 0 1-1.5-1.4L4 6h12Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`}
    >
      <path d="M5 7.5 10 12.5 15 7.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function ReelsPage() {
  const [transcript, setTranscript] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<HistoryEntry[]>(() => getReelEntries());
  const [expandedSavedAt, setExpandedSavedAt] = useState<number | null>(
    () => getReelEntries()[0]?.savedAt ?? null,
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // A generation in another tab writes to localStorage but doesn't touch this
    // tab's React state — re-read whenever that happens, or whenever this tab
    // regains focus (covers cached/backgrounded tabs missing the storage event).
    // Deliberately leaves expandedSavedAt alone here so it doesn't clobber whatever
    // the user has manually expanded/collapsed.
    function refresh() {
      setEntries(getReelEntries());
    }
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  function clearInputs() {
    setTranscript("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function toggleEntry(savedAt: number) {
    setExpandedSavedAt((prev) => (prev === savedAt ? null : savedAt));
  }

  function deleteEntry(savedAt: number) {
    deleteHistoryEntry(savedAt, "reel");
    const updated = getReelEntries();
    setEntries(updated);
    setExpandedSavedAt((prev) => (prev === savedAt ? updated[0]?.savedAt ?? null : prev));
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setTranscript(text);
  }

  async function handleSubmit() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/captions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");
      logHistoryEntry({
        kind: "reel",
        topic: data.clipTopic,
        guestName: data.guestName,
        counts: {
          captionSets: 1,
          captionOptions: data.captionVariants.length,
          hashtagSets: 1,
        },
        content: data,
      });
      const updated = getReelEntries();
      setEntries(updated);
      setExpandedSavedAt(updated[0]?.savedAt ?? null);
      clearInputs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <Nav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="animate-fade-up text-2xl font-bold text-slate-900">Reel Captions</h1>
        <p className="animate-fade-up mt-1 text-sm text-slate-600 [animation-delay:60ms]">
          Paste the transcript/script of a reel clip that&apos;s already been cut (e.g. via Opus
          Clip) to get caption options and hashtags.
        </p>

        <div className="animate-fade-up mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm [animation-delay:120ms]">
          <Field label="Clip transcript file (.txt)">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,text/plain"
              onChange={handleFile}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
            />
          </Field>

          <Field label="Or paste clip transcript">
            <textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={8}
              placeholder="Paste the reel clip's transcript/script here..."
              className={inputClass}
            />
          </Field>

          <button
            onClick={handleSubmit}
            disabled={loading || transcript.trim().length < 20}
            className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
              loading ? "animate-shimmer" : "bg-brand hover:bg-brand-dark"
            }`}
          >
            {loading ? (
              <>
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
                Generating…
              </>
            ) : (
              "Generate captions & hashtags"
            )}
          </button>

          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
          ) : null}
        </div>

        {entries.length > 0 ? (
          <div className="mt-8 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Generated captions <span className="text-slate-400">({entries.length})</span>
              </h2>
              <p className="text-xs text-slate-500">Kept on this device — click one to expand or collapse it.</p>
            </div>

            {entries.map((entry, i) => {
              const expanded = entry.savedAt === expandedSavedAt;
              const reusable = isValidCaptionsResult(entry.content);
              const result = reusable ? (entry.content as CaptionsResult) : null;
              const hashtagsText = result ? result.hashtags.map((h) => `#${h}`).join(" ") : "";

              return (
                <div
                  key={entry.savedAt}
                  className="animate-fade-up overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                  style={{ animationDelay: `${Math.min(i, 5) * 40}ms` }}
                >
                  <div className="flex w-full items-center gap-3 px-6 py-4">
                    <button
                      onClick={() => toggleEntry(entry.savedAt)}
                      disabled={!reusable}
                      className={`flex min-w-0 flex-1 items-center justify-between gap-4 text-left ${
                        reusable ? "cursor-pointer" : "cursor-default"
                      }`}
                    >
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-slate-900">{entry.topic}</h3>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {entry.guestName ? `${entry.guestName} · ` : ""}
                          {formatSavedAt(entry.savedAt)}
                          {!reusable ? " · no longer reopenable" : ""}
                        </p>
                      </div>
                      {reusable ? <ChevronIcon expanded={expanded} /> : null}
                    </button>
                    <button
                      onClick={() => deleteEntry(entry.savedAt)}
                      title="Delete this entry"
                      className="shrink-0 rounded-md p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                    >
                      <TrashIcon />
                    </button>
                  </div>

                  {expanded && result ? (
                    <div className="animate-fade-in space-y-4 border-t border-slate-100 px-6 py-6">
                      <div className="rounded-2xl border border-brand/20 bg-brand/5 px-5 py-4">
                        <h4 className="text-base font-bold text-slate-900">
                          {result.clipTopic}
                          {result.guestName ? (
                            <span className="ml-2 font-normal text-slate-500">
                              with {result.guestName}
                              {result.guestCompany ? `, ${result.guestCompany}` : ""}
                            </span>
                          ) : null}
                        </h4>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <div className="flex items-center gap-1.5 rounded-full border border-brand/20 bg-white px-3 py-1 text-xs font-medium text-slate-700">
                            <span className="font-bold text-brand">{result.captionVariants.length}</span>
                            caption options
                          </div>
                          <div className="flex items-center gap-1.5 rounded-full border border-brand/20 bg-white px-3 py-1 text-xs font-medium text-slate-700">
                            <span className="font-bold text-brand">{result.hashtags.length}</span>
                            hashtags
                          </div>
                        </div>
                      </div>

                      {result.captionVariants.map((v, vi) => (
                        <section key={vi} className="rounded-xl border border-slate-200 bg-white p-5">
                          <div className="flex items-center justify-between">
                            <h5 className="text-xs font-semibold uppercase tracking-wide text-brand">{v.style}</h5>
                            <CopyButton text={`${v.caption}\n\n${hashtagsText}`} />
                          </div>
                          <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
                            {v.caption}
                          </pre>
                        </section>
                      ))}

                      <section className="rounded-xl border border-slate-200 bg-white p-5">
                        <div className="flex items-center justify-between">
                          <h5 className="text-xs font-semibold uppercase tracking-wide text-brand">Hashtags</h5>
                          <CopyButton text={hashtagsText} />
                        </div>
                        <p className="mt-3 text-sm leading-relaxed text-slate-700">{hashtagsText}</p>
                      </section>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </main>
    </div>
  );
}
