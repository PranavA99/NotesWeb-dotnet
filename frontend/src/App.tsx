import { useCallback, useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, type Draft, type Note } from "./api";

const toDraft = (n: Note): Draft => ({ ...n, tags: n.tags.join(", ") });

export default function App({ onLogout }: { onLogout: () => void }) {
  const [tag, setTag] = useState("");
  const [preview, setPreview] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setNotes(await api.list(query, tag, signal));
      setError("");
    } catch (e) {
      if (!signal?.aborted) setError((e as Error).message);
    }
  }, [query, tag]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => load(controller.signal), 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [load]);

  function open(next: Draft) {
    if (dirty && !confirm("Discard unsaved changes?")) return;
    setDraft(next);
    setPreview(false);
    setDirty(false);
  }

  function edit(change: Partial<Draft>) {
    setDraft((d) => d && { ...d, ...change });
    setDirty(true);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const save = () => run(async () => {
    setDraft(toDraft(await api.save(draft!)));
    setDirty(false);
  });

  const remove = () => {
    if (!confirm("Delete this note permanently?")) return;
    run(async () => {
      await api.remove(draft!.id!);
      setDraft(null);
      setDirty(false);
    });
  };

  return (
    <div className="flex h-dvh flex-col bg-slate-50 text-slate-900 md:flex-row">
      <aside className="flex max-h-[40dvh] flex-col border-b border-slate-200 md:max-h-none md:w-80 md:border-r md:border-b-0">
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-semibold">Notes</h1>
            <button onClick={() => open({ title: "", content: "", tags: "" })} disabled={busy}
              className="rounded-md bg-indigo-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-800">
              New note
            </button>
          </div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes"
            aria-label="Search notes" className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-1 text-xs">
            {[...new Set([...(tag ? [tag] : []), ...notes.flatMap((n) => n.tags)])].map((t) => (
              <button key={t} onClick={() => setTag(t === tag ? "" : t)} aria-pressed={t === tag}
                className={`rounded-full px-2 py-1 ${t === tag ? "bg-indigo-700 text-white" : "bg-slate-200"}`}>{t}</button>
            ))}
          </div>
          <button onClick={() => { if (!dirty || confirm("Discard unsaved changes?")) onLogout(); }}
            className="text-sm text-slate-500 hover:underline">Log out</button>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {notes.map((n) => (
            <li key={n.id}>
              <button onClick={() => open(toDraft(n))} disabled={busy}
                className={`w-full border-l-4 px-4 py-3 text-left ${draft?.id === n.id ? "border-indigo-700 bg-indigo-50" : "border-transparent hover:bg-slate-100"}`}>
                <span className="block truncate font-medium">{n.title}</span>
                <span className="block truncate text-sm text-slate-500">{n.content || "Empty note"}</span>
              </button>
            </li>
          ))}
          {notes.length === 0 && <li className="px-4 text-sm text-slate-500">{query ? "No matching notes." : "No notes yet."}</li>}
        </ul>
      </aside>

      <main className="flex min-h-0 flex-1 flex-col p-4 md:p-8">
        {error && <p role="alert" className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {draft ? (
          <>
            <input value={draft.title} onChange={(e) => edit({ title: e.target.value })} maxLength={200}
              disabled={busy} placeholder="Title" aria-label="Title"
              className="mb-3 bg-transparent text-2xl font-semibold outline-none focus:border-b focus:border-indigo-700" />
            <input value={draft.tags} onChange={(e) => edit({ tags: e.target.value })} disabled={busy}
              placeholder="Tags, separated by commas" aria-label="Tags"
              className="mb-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm" />
            <button onClick={() => setPreview(!preview)} className="mb-2 self-end text-sm text-indigo-700 hover:underline">
              {preview ? "Edit" : "Preview"}
            </button>
            {preview ? (
              <div className="prose prose-slate max-w-none flex-1 overflow-auto rounded-md border border-slate-200 bg-white p-4">
                <Markdown remarkPlugins={[remarkGfm]}>{draft.content}</Markdown>
              </div>
            ) : (
              <textarea value={draft.content} onChange={(e) => edit({ content: e.target.value })}
                disabled={busy} placeholder="Write your note in Markdown" aria-label="Content"
                className="flex-1 resize-none rounded-md border border-slate-200 bg-white p-4 leading-relaxed" />
            )}
            <div className="mt-3 flex justify-between">
              <button onClick={save} disabled={busy || !dirty || !draft.title.trim()}
                className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
                {busy ? "Working…" : "Save note"}
              </button>
              {draft.id && <button onClick={remove} disabled={busy} className="text-sm text-red-700 hover:underline">Delete note</button>}
            </div>
          </>
        ) : (
          <p className="m-auto text-slate-500">Select a note, or create a new one.</p>
        )}
      </main>
    </div>
  );
}
