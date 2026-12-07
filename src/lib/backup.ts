import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { BACKUP_BUCKET, BACKUP_TABLES } from './backup-tables';

/** 보관 기간(일). 그보다 오래된 백업 폴더는 지웁니다. */
const KEEP_DAYS = 30;
const PAGE = 1000;

async function readAll(db: SupabaseClient, table: string, key: string) {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    // key가 "date,currency"처럼 여러 열이면 차례로 정렬
    let q = db.from(table).select('*');
    for (const col of key.split(',')) q = q.order(col);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

/** 한국 날짜 YYYY-MM-DD */
export function kstDate(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 모든 표를 JSON으로 내보내 Storage의 backups/YYYY-MM-DD/ 에 저장합니다. */
export async function runBackup() {
  const db = createAdminClient();
  const date = kstDate();
  const counts: Record<string, number> = {};
  for (const { table, key } of BACKUP_TABLES) {
    const rows = await readAll(db, table, key);
    counts[table] = rows.length;
    const { error } = await db.storage
      .from(BACKUP_BUCKET)
      .upload(`${date}/${table}.json`, JSON.stringify(rows), { contentType: 'application/json', upsert: true });
    if (error) throw new Error(`${table} 업로드 실패: ${error.message}`);
  }
  await db.storage
    .from(BACKUP_BUCKET)
    .upload(`${date}/_summary.json`, JSON.stringify({ date, createdAt: new Date().toISOString(), counts }), {
      contentType: 'application/json',
      upsert: true,
    });

  // 오래된 백업 정리
  const { data: folders } = await db.storage.from(BACKUP_BUCKET).list('', { limit: 1000 });
  const cutoff = new Date(Date.now() + 9 * 3600_000 - KEEP_DAYS * 86400_000).toISOString().slice(0, 10);
  const removed: string[] = [];
  for (const f of folders ?? []) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(f.name) && f.name < cutoff) {
      const { data: files } = await db.storage.from(BACKUP_BUCKET).list(f.name, { limit: 100 });
      const paths = (files ?? []).map((x) => `${f.name}/${x.name}`);
      if (paths.length) await db.storage.from(BACKUP_BUCKET).remove(paths);
      removed.push(f.name);
    }
  }
  return { date, counts, removed };
}
