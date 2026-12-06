import { readdir, readFile, writeFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const database = new PGlite()
const migrations = new URL('../supabase/migrations/', import.meta.url)
const quote = value => JSON.stringify(value)
function typeFor(type) {
  if (type.endsWith('[]')) return '(' + typeFor(type.slice(0, -2)) + ')[]'
  if (['smallint','integer','bigint','numeric','real','double precision'].includes(type)) return 'number'
  if (type === 'boolean') return 'boolean'
  if (['json','jsonb'].includes(type)) return 'Json'
  if (type === 'void') return 'undefined'
  return 'string'
}

try {
  await database.exec(await readFile(new URL('../tests/platform-fixture.sql', import.meta.url), 'utf8'))
  for (const file of (await readdir(migrations)).sort()) {
    if (file.endsWith('.sql')) await database.exec(await readFile(new URL(file, migrations), 'utf8'))
  }
  const { rows: columns } = await database.query(`
    SELECT c.relname AS table_name, a.attname AS name, pg_catalog.format_type(a.atttypid,NULL) AS type,
      a.attnotnull AS required, a.atthasdef OR a.attgenerated <> '' OR a.attidentity <> '' AS optional
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
    ORDER BY c.relname, a.attnum`)
  const { rows: relations } = await database.query(`
    SELECT fk.conname AS name, source.relname AS table_name, target.relname AS target,
      EXISTS (SELECT FROM pg_constraint constraint_row WHERE constraint_row.conrelid=fk.conrelid
        AND constraint_row.contype IN ('u','p') AND constraint_row.conkey=fk.conkey) AS one_to_one,
      array_agg(sa.attname ORDER BY pair.ordinality) AS columns,
      array_agg(ta.attname ORDER BY pair.ordinality) AS target_columns
    FROM pg_constraint fk JOIN pg_class source ON source.oid=fk.conrelid
    JOIN pg_class target ON target.oid=fk.confrelid
    CROSS JOIN LATERAL unnest(fk.conkey,fk.confkey) WITH ORDINALITY pair(source_col,target_col,ordinality)
    JOIN pg_attribute sa ON sa.attrelid=source.oid AND sa.attnum=pair.source_col
    JOIN pg_attribute ta ON ta.attrelid=target.oid AND ta.attnum=pair.target_col
    WHERE fk.contype='f' AND source.relnamespace='public'::regnamespace AND target.relnamespace='public'::regnamespace
    GROUP BY fk.oid,source.relname,target.relname ORDER BY fk.conname`)
  const { rows: functions } = await database.query(`
    SELECT p.proname AS name, p.proargnames AS arguments, p.proargmodes::text[] AS modes,
      format_type(p.prorettype,NULL) AS result, p.proretset AS returns_set,
      ARRAY(SELECT format_type(arg,NULL) FROM unnest(coalesce(p.proallargtypes,p.proargtypes::oid[])) arg) AS types
    FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prorettype <> 'trigger'::regtype
    ORDER BY p.proname`)
  const output = ['// Generated from the Supabase SQL migrations by scripts/generate-database-types.mjs.',
    'export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]',
    '', 'export type Database = {', '  public: {', '    Tables: {']
  for (const name of new Set(columns.map(column => column.table_name))) {
    const fields = columns.filter(column => column.table_name === name)
    output.push('      ' + name + ': {')
    for (const shape of ['Row','Insert','Update']) {
      output.push('        ' + shape + ': {')
      for (const field of fields) {
        const optional = shape === 'Update' || (shape === 'Insert' && (field.optional || !field.required))
        output.push('          ' + field.name + (optional ? '?' : '') + ': ' + typeFor(field.type) + (field.required ? '' : ' | null'))
      }
      output.push('        }')
    }
    const keys = relations.filter(relation => relation.table_name === name)
    output.push('        Relationships: [' + (keys.length ? '' : ']'))
    for (const key of keys) {
      output.push('          { foreignKeyName: ' + quote(key.name) + '; columns: ' + quote(key.columns) +
        '; isOneToOne: ' + key.one_to_one + '; referencedRelation: ' + quote(key.target) +
        '; referencedColumns: ' + quote(key.target_columns) + ' },')
    }
    if (keys.length) output.push('        ]')
    output.push('      }')
  }
  output.push('    }', '    Views: Record<never, never>', '    Functions: {')
  for (const fn of functions) {
    const fields = fn.arguments?.map((name, index) => ({
      declaration: name + ': ' + typeFor(fn.types[index]),
      mode: fn.modes?.[index] ?? 'i',
    })) ?? []
    const args = fields.filter(field => ['i','b','v'].includes(field.mode)).map(field => field.declaration).join('; ')
    const columns = fields.filter(field => ['o','b','t'].includes(field.mode)).map(field => field.declaration).join('; ')
    const result = columns ? '{ ' + columns + ' }' : typeFor(fn.result)
    output.push('      ' + fn.name + ': { Args: ' + (args ? '{ ' + args + ' }' : 'Record<never, never>') +
      '; Returns: ' + result + (fn.returns_set ? '[]' : '') + ' }')
  }
  output.push('    }', '    Enums: Record<never, never>', '    CompositeTypes: Record<never, never>', '  }', '}', '')
  await writeFile(new URL('../app/types/database.generated.ts', import.meta.url),output.join('\n'))
} finally {
  await database.close()
}
