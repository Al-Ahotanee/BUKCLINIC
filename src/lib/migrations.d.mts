export const ROLES_SQL_LIST: string;
export const BACKFILL_PATIENTS_SQL: string;
export const MIGRATIONS: Array<{ id: string; statements: string[] }>;
export function runMigrations(exec: (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>): Promise<void>;
