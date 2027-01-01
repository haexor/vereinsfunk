import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>
export type MemoryTables = Record<string, Row[]>

interface Options {
  /** Spalten, die eine Tabelle beim Einfuegen selbst setzt. */
  defaults?: Record<string, () => Row>
  /** Spaltengruppen, die eindeutig sein muessen. */
  unique?: Record<string, string[]>
  /** Laeuft vor jedem Schreibvorgang, etwa um eine gleichzeitige Aenderung nachzustellen. */
  beforeWrite?: (table: string, operation: 'insert' | 'update' | 'delete') => void
  /** Datenbankfunktionen, die der Test braucht. */
  functions?: Record<string, (client: SupabaseClient, parameters: Row) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>>
}

/** Bedingung aus `.or(...)`: `spalte.is.null`, `spalte.eq.wert`, `spalte.lt.wert` und `and(...)` davon. */
function matchesCondition(row: Row, condition: string): boolean {
  if (condition.startsWith('and(')) return condition.slice(4, -1).split(',').every((part) => matchesCondition(row, part))
  const [, column, operator, value] = /^(\w+)\.(is|eq|lt)\.(.*)$/.exec(condition)!
  const [actual, wanted] = [row[column!] ?? null, value!.replaceAll('"', '')]
  if (operator === 'is') return actual === null
  return actual !== null && (operator === 'eq' ? actual === wanted : String(actual) < wanted)
}

/**
 * Supabase-Fake, der Filter wirklich anwendet: Eine vergessene Bedingung faellt damit im Test auf.
 * Eingebettet wird nur `versions` einer Karte, sortiert und begrenzt wie in der Abfrage.
 */
export function memoryDatabase(tables: MemoryTables, options: Options = {}) {
  const files = new Map<string, Buffer>()

  function query(table: string) {
    const rows = (tables[table] ??= [])
    const filters: ((row: Row) => boolean)[] = []
    let operation: 'select' | 'insert' | 'update' | 'delete' = 'select'
    let values: Row = {}
    let embedLimit = Infinity
    let embedAscending = false
    const orders: { column: string; ascending: boolean }[] = []
    // Wie max_rows=1000 in supabase/config.toml: ohne range() kommt nie mehr zurueck.
    let page = { from: 0, to: 999 }

    const run = (): { data: Row[]; error: { code: string; message: string } | null } => {
      if (operation !== 'select') options.beforeWrite?.(table, operation)
      const matching = rows.filter((row) => filters.every((filter) => filter(row)))
      if (operation === 'insert') {
        const row = { ...options.defaults?.[table]?.(), ...values }
        const unique = options.unique?.[table]
        if (unique && rows.some((other) => unique.every((column) => other[column] === row[column])))
          return { data: [], error: { code: '23505', message: 'duplicate key' } }
        rows.push(row)
        return { data: [row], error: null }
      }
      if (operation === 'update') for (const row of matching) Object.assign(row, values)
      if (operation === 'delete') tables[table] = rows.filter((row) => !matching.includes(row))
      const compare = (a: Row, b: Row) => orders.reduce((result, { column, ascending }) => result || String(a[column]).localeCompare(String(b[column]), 'en', { numeric: true }) * (ascending ? 1 : -1), 0)
      const sorted = [...matching].sort(compare).slice(page.from, page.to + 1)
      if (table !== 'player_cards') return { data: sorted, error: null }
      const versionsOf = (card: Row) => (tables.player_card_versions ?? []).filter((version) => version.card_id === card.id)
        .sort((a, b) => (Number(a.number) - Number(b.number)) * (embedAscending ? 1 : -1)).slice(0, embedLimit)
      return { data: sorted.map((row) => ({ ...row, versions: versionsOf(row) })), error: null }
    }
    const one = async (isRequired: boolean) => {
      const { data, error } = run()
      if (error) return { data: null, error }
      return data[0] || !isRequired ? { data: data[0] ?? null, error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } }
    }
    const builder: Record<string, unknown> = {
      select: () => builder,
      insert: (row: Row) => { operation = 'insert'; values = row; return builder },
      update: (row: Row) => { operation = 'update'; values = row; return builder },
      delete: () => { operation = 'delete'; return builder },
      eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return builder },
      neq: (column: string, value: unknown) => { filters.push((row) => row[column] !== value); return builder },
      or: (conditions: string) => { const any = conditions.match(/and\([^)]*\)|[^,]+/g)!; filters.push((row) => any.some((condition) => matchesCondition(row, condition))); return builder },
      is: (column: string, value: unknown) => { filters.push((row) => (row[column] ?? null) === value); return builder },
      in: (column: string, list: unknown[]) => { filters.push((row) => list.includes(row[column])); return builder },
      order: (column: string, given: { ascending?: boolean; referencedTable?: string } = {}) => {
        if (given.referencedTable) embedAscending = given.ascending ?? true
        else orders.push({ column, ascending: given.ascending ?? true })
        return builder
      },
      limit: (count: number, given: { referencedTable?: string } = {}) => { if (given.referencedTable) embedLimit = count; return builder },
      range: (from: number, to: number) => { page = { from, to: Math.min(to, from + 999) }; return builder },
      single: () => one(true),
      maybeSingle: () => one(false),
      then: (resolve: (result: unknown) => unknown) => resolve(run()),
    }
    return builder
  }

  const storage = {
    from: (bucket: string) => ({
      upload: async (path: string, body: Buffer) => { files.set(`${bucket}/${path}`, body); return { data: { path }, error: null } },
      remove: async (paths: string[]) => { for (const path of paths) files.delete(`${bucket}/${path}`); return { data: [], error: null } },
      createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.example/${bucket}/${path}?token=t` }, error: null }),
      createSignedUrls: async (paths: string[]) => ({
        data: paths.map((path) => ({ path, signedUrl: files.has(`${bucket}/${path}`) ? `https://storage.example/${bucket}/${path}?token=t` : null })), error: null,
      }),
    }),
  }
  const client = {
    from: query, storage,
    rpc: async (name: string, parameters: Row) => await options.functions![name]!(client, parameters),
  } as unknown as SupabaseClient
  return { client, tables, files }
}
