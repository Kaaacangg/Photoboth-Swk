/**
 * Utilitas penyimpanan otomatis ke folder lokal perangkat
 * menggunakan File System Access API (Chrome / Edge desktop).
 */

export interface LocalFileWritableStream {
  write: (data: Blob | BufferSource | string) => Promise<void>;
  close: () => Promise<void>;
}

export interface LocalFileHandle {
  createWritable: () => Promise<LocalFileWritableStream>;
}

export interface LocalDirectoryHandle {
  readonly name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<LocalFileHandle>;
  queryPermission?: (descriptor?: {
    mode?: "read" | "readwrite";
  }) => Promise<"granted" | "denied" | "prompt">;
  requestPermission?: (descriptor?: {
    mode?: "read" | "readwrite";
  }) => Promise<"granted" | "denied" | "prompt">;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: "read" | "readwrite";
  }) => Promise<LocalDirectoryHandle>;
}

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    typeof (window as WindowWithDirectoryPicker).showDirectoryPicker ===
    "function"
  );
}

/**
 * Membuat ID sesi unik per customer dengan waktu lokal: sesi-YYYYMMDD-HHMMSS
 */
export function generateSessionId(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `sesi-${year}${month}${day}-${hours}${minutes}${seconds}`;
}

export async function pickLocalDirectory(): Promise<{
  handle: LocalDirectoryHandle | null;
  cancelled?: boolean;
  error?: string;
}> {
  if (!isFileSystemAccessSupported()) {
    return {
      handle: null,
      error:
        "Browser ini belum mendukung File System Access API. Gunakan Google Chrome atau Microsoft Edge di desktop.",
    };
  }

  try {
    const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker!;
    const handle = await picker({
      id: "photo-by-swayanaka-archive",
      mode: "readwrite",
    });

    if (handle.queryPermission && handle.requestPermission) {
      const permission = await handle.queryPermission({ mode: "readwrite" });
      if (permission !== "granted") {
        const requested = await handle.requestPermission({ mode: "readwrite" });
        if (requested !== "granted") {
          return {
            handle: null,
            error: "Izin tulis ke folder lokal ditolak oleh browser.",
          };
        }
      }
    }

    return { handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { handle: null, cancelled: true };
    }
    return {
      handle: null,
      error:
        err instanceof Error
          ? err.message
          : "Gagal memilih folder penyimpanan lokal.",
    };
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(",");
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : "";
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Menulis data URL JPEG kualitas penuh langsung ke folder lokal di latar belakang.
 * Selalu aman (tidak melempar uncaught error) agar alur photobooth tidak pernah terganggu.
 */
export async function saveDataUrlToDirectory(
  dirHandle: LocalDirectoryHandle | null,
  filename: string,
  dataUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!dirHandle) {
    return { ok: false, error: "Folder penyimpanan lokal belum dipilih." };
  }

  try {
    if (dirHandle.queryPermission) {
      const perm = await dirHandle.queryPermission({ mode: "readwrite" });
      if (perm !== "granted") {
        return {
          ok: false,
          error: "Izin akses tulis folder lokal tidak lagi aktif.",
        };
      }
    }

    const blob = dataUrlToBlob(dataUrl);
    const fileHandle = await dirHandle.getFileHandle(filename, {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();

    return { ok: true };
  } catch (err) {
    console.warn(`[LocalAutoSave] Gagal menyimpan ${filename}:`, err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal menulis file ke folder lokal.",
    };
  }
}
