export function isMissingSupabaseSchemaObject(error: { code?: string }) {
  return ["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code ?? "");
}