// Reads and checks the export off the main thread, so a large shop never freezes the page.
// The files stay in memory here; nothing is sent anywhere.
import { examine, ExportError, type Report } from "@samalbanese/shopify-xray";
import { FileError, readTable } from "../parse/table.ts";

export interface FileBytes {
  name: string;
  bytes: ArrayBuffer;
}
export type Reply = { report: Report } | { error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<FileBytes[]>) => void) | null;
  postMessage(message: Reply): void;
};

function read({ name, bytes }: FileBytes) {
  if (/\.zip$/i.test(name))
    throw new FileError(`${name} is a zip. Unzip it, then drop in all the CSV files that were inside.`);
  try {
    return { name, table: readTable(name, bytes).table };
  } catch (err) {
    throw err instanceof FileError ? new FileError(`${name}: ${err.message}`) : err;
  }
}

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ report: examine(data.map(read)) });
  } catch (err) {
    const known = err instanceof FileError || err instanceof ExportError;
    scope.postMessage({
      error: known
        ? err.message
        : "This file couldn’t be read. Export it from Shopify again and try once more.",
    });
  }
};
