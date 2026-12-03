/**
 * expo-file-system for the flow tests: an in-memory disk that keeps what is
 * written to it, so a downloaded chapter can be checked and read back, and a
 * download fetches its file over the phone's network (`network.ts`).
 * `jest.flows.config.js` maps the module here; `disk` reads and clears it.
 *
 * What the app calls is implemented: `File` and `Directory` built from parts,
 * `uri`, `name`, `exists`, `size`, `info()`, `parentDirectory`, `delete()`,
 * `create()`, `move()`, `copy()`, `rename()`, reading and writing text and
 * bytes, `open().readBytes()`, `list()` and `File.downloadFileAsync()`.
 */
import { appFetch } from "./network";

const files = new Map<string, Uint8Array>();
const directories = new Set<string>();

const DOCUMENTS = "/documents";
const CACHE = "/cache";

const pathOf = (part: string) =>
  part.replace(/^file:\/\//, "").replace(/\/+$/, "") || "/";

const join = (parts: (string | Entry)[]) =>
  pathOf(
    parts
      .map((part) => (typeof part === "string" ? part : part.path))
      .join("/")
      .replace(/^file:\/\//, "")
      .replace(/\/{2,}/g, "/"),
  );

const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/";

/** Every directory above `path`, so a file never sits in a missing one. */
const ensureParents = (path: string) => {
  for (let parent = parentOf(path); parent !== "/"; parent = parentOf(parent)) {
    directories.add(parent);
  }
};

const under = (path: string) => (candidate: string) =>
  candidate.startsWith(`${path}/`);

abstract class Entry {
  path: string;

  constructor(...parts: (string | Entry)[]) {
    this.path = join(parts);
  }

  get name() {
    return this.path.slice(this.path.lastIndexOf("/") + 1);
  }

  get parentDirectory() {
    return new FakeDirectory(parentOf(this.path));
  }
}

class FakeFile extends Entry {
  get uri() {
    return `file://${this.path}`;
  }

  get exists() {
    return files.has(this.path);
  }

  get size() {
    return files.get(this.path)?.byteLength ?? 0;
  }

  info() {
    return { exists: this.exists, size: this.size, uri: this.uri };
  }

  create() {
    ensureParents(this.path);
    files.set(this.path, new Uint8Array());
  }

  delete() {
    if (!files.delete(this.path)) throw new Error(`No file at ${this.path}`);
  }

  write(content: string | Uint8Array) {
    ensureParents(this.path);
    files.set(
      this.path,
      typeof content === "string" ? new TextEncoder().encode(content) : content,
    );
  }

  writeSync(content: string | Uint8Array) {
    this.write(content);
  }

  bytesSync() {
    const bytes = files.get(this.path);
    if (!bytes) throw new Error(`No file at ${this.path}`);
    return bytes;
  }

  async bytes() {
    return this.bytesSync();
  }

  textSync() {
    return new TextDecoder().decode(this.bytesSync());
  }

  async text() {
    return this.textSync();
  }

  base64Sync() {
    return Buffer.from(this.bytesSync()).toString("base64");
  }

  async base64() {
    return this.base64Sync();
  }

  open() {
    const bytes = this.bytesSync();
    let offset = 0;
    return {
      readBytes: (length: number) => {
        const read = bytes.slice(offset, offset + length);
        offset += read.byteLength;
        return read;
      },
      close: () => {},
    };
  }

  /** Where a move or copy to `destination` lands: into a directory, under this name. */
  private target(destination: FakeFile | FakeDirectory | string) {
    if (destination instanceof FakeDirectory) {
      return join([destination.path, this.name]);
    }
    return typeof destination === "string"
      ? pathOf(destination)
      : destination.path;
  }

  copy(destination: FakeFile | FakeDirectory | string) {
    const to = this.target(destination);
    ensureParents(to);
    files.set(to, this.bytesSync());
  }

  move(destination: FakeFile | FakeDirectory | string) {
    const to = this.target(destination);
    this.copy(to);
    files.delete(this.path);
    this.path = to;
  }

  rename(name: string) {
    this.move(join([parentOf(this.path), name]));
  }

  /**
   * Fetches `url` over the phone's network into `destination` (a file, or a
   * directory to put it in under the URL's last segment). Throws on an error
   * status, as the native download does.
   */
  static async downloadFileAsync(
    url: string,
    destination: FakeFile | FakeDirectory,
    options?: { headers?: Record<string, string>; idempotent?: boolean },
  ) {
    const response = await appFetch(url, { headers: options?.headers });
    if (!response.ok) {
      throw new Error(`Download failed with status ${response.status}`);
    }
    const file =
      destination instanceof FakeDirectory
        ? new FakeFile(
            destination,
            new URL(url).pathname.split("/").pop() ?? "",
          )
        : destination;
    if (file.exists && !options?.idempotent) {
      throw new Error(`Destination already exists: ${file.path}`);
    }
    file.write(new Uint8Array(await response.arrayBuffer()));
    return file;
  }
}

class FakeDirectory extends Entry {
  get uri() {
    return `file://${this.path}/`;
  }

  get exists() {
    return directories.has(this.path);
  }

  get size() {
    let total = 0;
    for (const [path, bytes] of files) {
      if (under(this.path)(path)) total += bytes.byteLength;
    }
    return total;
  }

  info() {
    return { exists: this.exists, size: this.size, uri: this.uri };
  }

  create(options?: { intermediates?: boolean; idempotent?: boolean }) {
    if (this.exists && !options?.idempotent) {
      throw new Error(`Directory already exists: ${this.path}`);
    }
    ensureParents(this.path);
    directories.add(this.path);
  }

  delete() {
    if (!this.exists) throw new Error(`No directory at ${this.path}`);
    directories.delete(this.path);
    for (const path of [...directories].filter(under(this.path))) {
      directories.delete(path);
    }
    for (const path of [...files.keys()].filter(under(this.path))) {
      files.delete(path);
    }
  }

  /** The entries directly inside. */
  list() {
    const direct = (path: string) =>
      under(this.path)(path) && parentOf(path) === this.path;
    return [
      ...[...directories].filter(direct).map((path) => new FakeDirectory(path)),
      ...[...files.keys()].filter(direct).map((path) => new FakeFile(path)),
    ];
  }

  move(destination: FakeDirectory | string) {
    const to =
      typeof destination === "string"
        ? pathOf(destination)
        : join([destination.path, this.name]);
    const from = this.path;
    const moved = (path: string) => to + path.slice(from.length);
    for (const path of [...directories].filter(under(from))) {
      directories.delete(path);
      directories.add(moved(path));
    }
    for (const [path, bytes] of [...files].filter(([path]) =>
      under(from)(path),
    )) {
      files.delete(path);
      files.set(moved(path), bytes);
    }
    directories.delete(from);
    ensureParents(to);
    directories.add(to);
    this.path = to;
  }

  rename(name: string) {
    this.move(join([parentOf(this.path), name]));
  }
}

const reset = () => {
  files.clear();
  directories.clear();
  directories.add(DOCUMENTS);
  directories.add(CACHE);
};
reset();

export const fileSystemModule = {
  File: FakeFile,
  Directory: FakeDirectory,
  Paths: {
    get document() {
      return new FakeDirectory(DOCUMENTS);
    },
    get cache() {
      return new FakeDirectory(CACHE);
    },
    totalDiskSpace: 64_000_000_000,
    availableDiskSpace: 10_000_000_000,
  },
};

export const disk = {
  /** Every file on the disk, by path. */
  files: () => [...files.keys()],
  /** A file's content, or nothing. */
  read: (uri: string) => files.get(pathOf(uri)),
  /** Puts a file on the disk. */
  write: (uri: string, content: Uint8Array) => {
    const path = pathOf(uri);
    ensureParents(path);
    files.set(path, content);
  },
  /** Empties it, but for the app's own folders; call in `afterEach`. */
  clear: reset,
};
