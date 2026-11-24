"use client";

import { type FormEvent, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { authorizeUploadAction, completeUploadAction } from "@/features/library/actions";
import type { UploadAuthorization } from "@/features/library/types";

function putFile(authorization: UploadAuthorization, file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error("The upload was interrupted. Try again."));
    request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total > 0) {
        onProgress(Math.round(100 * loaded / total));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
      } else {
        fail();
      }
    };
    request.onerror = fail;
    request.ontimeout = fail;
    request.onabort = fail;
    request.open("PUT", authorization.upload_url);
    request.timeout = 300_000;
    for (const [name, value] of Object.entries(authorization.headers)) {
      request.setRequestHeader(name, value);
    }
    request.send(file);
  });
}

export function UploadForm() {
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [stage, setStage] = useState<"authorizing" | "uploading" | "verifying" | null>(null);
  const [progress, setProgress] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file || busy.current) {
      return;
    }
    busy.current = true;
    setStage("authorizing");
    setProgress(0);
    setFeedback(null);
    try {
      const authorization = await authorizeUploadAction(file.name, file.size);
      if (!authorization.ok) {
        setFeedback({ ok: false, text: authorization.error });
        return;
      }
      setStage("uploading");
      await putFile(authorization.data, file, setProgress);
      setStage("verifying");
      const result = await completeUploadAction(authorization.data.document_id);
      if (!result.ok) {
        setFeedback({ ok: false, text: result.error });
        return;
      }
      if (fileInput.current) {
        fileInput.current.value = "";
      }
      setFeedback({ ok: true, text: "Upload complete." });
    } catch {
      setFeedback({ ok: false, text: "The upload didn’t finish. Try again." });
    } finally {
      setStage(null);
      busy.current = false;
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-medium" htmlFor="document-file">Choose a PDF or text file</label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          className="min-w-0 max-w-full text-sm file:mr-2 file:rounded-md file:border file:bg-secondary file:px-2 file:py-1"
          id="document-file"
          type="file"
          ref={fileInput}
          required
          disabled={stage !== null}
          onChange={() => setFeedback(null)}
        />
        <button
          type="submit"
          disabled={stage !== null}
          className="min-h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          Upload
        </button>
      </div>
      {stage === "authorizing" && <p role="status">Preparing upload…</p>}
      {stage === "uploading" && <progress aria-label="Upload progress" max={100} value={progress} />}
      {stage === "verifying" && <p role="status">Verifying file…</p>}
      {feedback && (
        <Alert variant={feedback.ok ? "success" : "destructive"}>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}
