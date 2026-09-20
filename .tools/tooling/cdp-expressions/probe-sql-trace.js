/**
 * Dumps the SQL the renderer actually issued to the stubbed SQLite plugin.
 *
 * This is how the harness verifies what the app tries to persist, and it is the
 * fastest way to see why a migration loop would not settle: the statement text and
 * bound values show whether a write landed and whether the read back matches.
 */
;(() => {
  const trace = window.__SQL_TRACE__ || []
  const kinds = {}
  for (const t of trace) kinds[t.kind] = (kinds[t.kind] || 0) + 1
  return {
    total: trace.length,
    kinds,
    statements: Array.from(new Set(trace.map((t) => t.statement))).slice(0, 25),
    keyValueOps: trace.filter((t) => /key_value/i.test(t.statement)).slice(0, 15),
  }
})()
