# expo-file-system's File.write Is Async

**Date**: 2026-12-01
**Category**: storage
**Key files**: `adafin/manhwa/downloads/chapterFiles.ts`,
`node_modules/expo-file-system/build/internal/NativeFileSystem.types.d.ts`

## Detail

In expo-file-system 58, `File.write(content)` returns a promise; the
synchronous version is `File.writeSync(content)`. The types allow calling
`write` without awaiting it, and nothing warns.

The offline chapter store wrote `manifest.json` into a chapter's partial folder
with `write` and renamed the folder straight after. The rename usually won:
the native write then failed with `java.io.IOException: No such file or
directory`, surfacing only as an "Uncaught (in promise)" toast, and the chapter
was committed without its manifest, so the reader could not open it offline.
The first download in a session sometimes won the race, which hid the bug.

Use `writeSync` (or await `write`) before moving, renaming or deleting the
folder the file is in. The same goes for `text()` / `bytes()` against
`textSync()` / `bytesSync()`.

## Symptom pattern

A red "Uncaught (in promise, id: N) Error: Call to function
'FileSystemFile.write' has been rejected" toast, logcat `Caused by:
java.io.IOException: No such file or directory`, and a file missing from a
folder that was moved or renamed right after writing it.
