"use client";

// A private file's address: a signed link online, the phone's saved copy when
// there is no signal or the link can't be made (2 Dec 2026, offline). The saved
// copies are made by useSaveFilesOffline; storage rules in lib/offline/fileCache.

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isOffline, savedFileUrl } from "@/lib/offline/fileCache";

export type FileUrlState = "loading" | "ready" | "failed";

/** Signed online, else the saved copy. `failed` when neither exists. */
export async function resolveFileUrl(path: string): Promise<{ url: string; local: boolean } | null> {
  if (isOffline()) {
    const local = await savedFileUrl(path);
    return local ? { url: local, local: true } : null;
  }
  try {
    const { data, error } = await createClient().storage.from("card-attachments").createSignedUrl(path, 3600);
    if (!error && data?.signedUrl) return { url: data.signedUrl, local: false };
  } catch {
    // A dropped connection that the browser hasn't noticed yet: try the saved copy.
  }
  const local = await savedFileUrl(path);
  return local ? { url: local, local: true } : null;
}

export function useFileUrl(path: string | null | undefined): { url: string | null; state: FileUrlState } {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<FileUrlState>(path ? "loading" : "failed");
  useEffect(() => {
    if (!path) { setUrl(null); setState("failed"); return; }
    let off = false;
    let made: string | null = null;
    setState("loading");
    resolveFileUrl(path).then((r) => {
      if (r?.local) made = r.url;
      if (off) { if (made) URL.revokeObjectURL(made); return; }
      setUrl(r?.url ?? null);
      setState(r ? "ready" : "failed");
    });
    return () => { off = true; if (made) URL.revokeObjectURL(made); };
  }, [path]);
  return { url, state };
}
