import type { Report } from "@samalbanese/shopify-xray";
import type { FileBytes, Reply } from "./worker.ts";

/** Checks one or more exports in a worker of their own. Errors are plain sentences, safe to show. */
export async function examineFiles(files: File[]): Promise<Report> {
  const message: FileBytes[] = await Promise.all(
    files.map(async (file) => ({ name: file.name, bytes: await file.arrayBuffer() })),
  );
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Reply>) =>
        "report" in data ? resolve(data.report) : reject(new Error(data.error));
      worker.onerror = () =>
        reject(new Error("The checker stopped unexpectedly. Reload the page and try again."));
      worker.postMessage(
        message,
        message.map((m) => m.bytes),
      );
    });
  } finally {
    worker.terminate();
  }
}

/** The made-up shop. Loaded only when someone asks for it. */
export async function sampleShop(): Promise<File> {
  const { default: csv } = await import("../../samples/shopify-export.csv?raw");
  return new File([csv], "tansy-lane-sample.csv", { type: "text/csv" });
}
