import { runStorageMigrations } from "@/utils/migrations";

// Must be the app's first import: modules read MMKV while evaluating, before a
// call in the layout's body would run.
runStorageMigrations();
