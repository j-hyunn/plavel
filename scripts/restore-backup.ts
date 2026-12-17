/**
 * 백업 복원 (WBS 1.9 "복원 테스트 1회").
 *
 *   npm run restore-backup -- 2026-12-10            # 미리보기: 무엇을 몇 줄 넣을지만 보여 줌
 *   npm run restore-backup -- 2026-12-10 --apply    # 실제로 넣기(같은 id는 덮어씀)
 *   npm run restore-backup -- 2026-12-10 --apply --only videos,video_places
 *
 * 필요한 값: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY (.env.local 또는 환경 변수)
 * 복원 대상 프로젝트를 바꾸려면 위 두 값을 그 프로젝트 것으로 넣으세요(예: 새로 만든 테스트 프로젝트).
 * 백업은 같은 값의 프로젝트에서 읽습니다. 다른 곳에서 읽으려면 BACKUP_SUPABASE_URL, BACKUP_SUPABASE_SECRET_KEY.
 */
import { createClient } from '@supabase/supabase-js';
import { BACKUP_BUCKET, BACKUP_TABLES } from '../src/lib/backup-tables';

process.loadEnvFile?.('.env.local');

const [date, ...flags] = process.argv.slice(2);
if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  console.error('사용법: npm run restore-backup -- YYYY-MM-DD [--apply] [--only 표1,표2]');
  process.exit(1);
}
const apply = flags.includes('--apply');
const onlyIdx = flags.indexOf('--only');
const only = onlyIdx >= 0 ? new Set(flags[onlyIdx + 1]?.split(',')) : null;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error('NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY가 필요합니다.');
  process.exit(1);
}
const target = createClient(url, key, { auth: { persistSession: false } });
const source = createClient(process.env.BACKUP_SUPABASE_URL || url, process.env.BACKUP_SUPABASE_SECRET_KEY || key, {
  auth: { persistSession: false },
});

/**
 * 2026-12-17 이전 백업의 videos 줄을 지금 규칙에 맞게: 조회수·좋아요 수는 비우고(정책 III.E.4),
 * API 값을 받은 때(api_fetched_at)가 없으면 처음 넣은 때로 채워 30일 다시 받기 대상에 넣음.
 */
function oldVideoRow(row: Record<string, unknown>) {
  const r: Record<string, unknown> = { ...row, view_count: null, like_count: null };
  if (!('api_fetched_at' in r) && (r.search_id != null || r.channel_id != null)) r.api_fetched_at = r.created_at;
  return r;
}

async function main() {
  for (const { table, key: pk } of BACKUP_TABLES) {
    if (only && !only.has(table)) continue;
    const { data, error } = await source.storage.from(BACKUP_BUCKET).download(`${date}/${table}.json`);
    if (error) {
      console.log(`- ${table}: 백업 파일 없음 (${error.message})`);
      continue;
    }
    const rows = (JSON.parse(await data.text()) as Record<string, unknown>[]).map((r) => (table === 'videos' ? oldVideoRow(r) : r));
    if (!apply) {
      console.log(`- ${table}: ${rows.length}줄 (미리보기)`);
      continue;
    }
    for (let i = 0; i < rows.length; i += 500) {
      const { error: upErr } = await target.from(table).upsert(rows.slice(i, i + 500), { onConflict: pk });
      if (upErr) throw new Error(`${table}: ${upErr.message}`);
    }
    console.log(`✓ ${table}: ${rows.length}줄 넣음`);
  }
  if (!apply) {
    console.log('\n실제로 넣으려면 --apply 를 붙이세요.');
    return;
  }
  // 빈 프로젝트에 넣었을 때 다음 insert가 기존 id와 부딪히지 않게 번호 생성기를 맞춥니다.
  const { error: seqErr } = await target.rpc('sync_identity_sequences');
  if (seqErr) throw new Error(`번호 맞추기 실패: ${seqErr.message}`);
  console.log('✓ 번호(identity) 맞춤');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
