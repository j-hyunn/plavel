/**
 * 접근 규칙 테스트 (WBS 1.3 완료 기준: "남의 여행을 읽을 수 없는 테스트 통과")
 * 실제 Postgres(PGlite)에 마이그레이션을 그대로 적용하고, 사용자 A·B·비로그인으로 바꿔 가며 확인합니다.
 * 실행: npm run test:db
 */
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const db = new PGlite();

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed++;
}

async function as<T>(role: 'anon' | 'authenticated' | 'service_role', userId: string | null, fn: () => Promise<T>) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${userId ?? ''}', false); set role ${role};`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role;');
  }
}

async function rows(sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as Record<string, unknown>[];
}

async function fails(sql: string, params: unknown[] = []) {
  try {
    await db.query(sql, params);
    return false;
  } catch {
    return true;
  }
}

async function main() {
  await db.exec(readFileSync(join(root, 'supabase/tests/supabase-stub.sql'), 'utf8'));
  const dir = join(root, 'supabase/migrations');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
  }

  // 카카오 로그인 흉내: auth.users에 넣으면 프로필이 생겨야 함
  const [a] = await rows(
    `insert into auth.users (raw_user_meta_data) values ('{"provider_id":"1001","name":"제현","avatar_url":"https://k.kakaocdn.net/a.jpg"}') returning id`,
  );
  const [b] = await rows(`insert into auth.users (raw_user_meta_data) values ('{"sub":"2002","full_name":"민지"}') returning id`);
  const A = a.id as string;
  const B = b.id as string;
  const [pa] = await rows('select kakao_id, nickname, avatar_url from public.profiles where id = $1', [A]);
  check('로그인하면 프로필이 생김(회원번호·닉네임·사진)', pa?.kakao_id === '1001' && pa?.nickname === '제현' && !!pa?.avatar_url);
  const [pb] = await rows('select kakao_id, nickname from public.profiles where id = $1', [B]);
  check('sub·full_name 형식도 읽음', pb?.kakao_id === '2002' && pb?.nickname === '민지');

  // A가 여행을 만들고 대화를 남김
  const tripA = await as('authenticated', A, async () => {
    const [t] = await rows(`insert into public.trips (title) values ('A의 도쿄 여행') returning id, user_id`);
    check('A가 여행을 만들 수 있음', t?.user_id === A);
    await rows(`insert into public.trip_messages (trip_id, role, content) values ($1, 'user', '3박 4일 도쿄')`, [t.id]);
    return t.id as string;
  });

  await as('authenticated', B, async () => {
    check('B는 A의 여행을 읽을 수 없음', (await rows('select * from public.trips where id = $1', [tripA])).length === 0);
    check('B는 A의 대화를 읽을 수 없음', (await rows('select * from public.trip_messages where trip_id = $1', [tripA])).length === 0);
    check('B는 A의 프로필을 읽을 수 없음', (await rows('select * from public.profiles where id = $1', [A])).length === 0);
    const upd = await rows(`update public.trips set title = '해킹' where id = $1 returning id`, [tripA]);
    check('B는 A의 여행을 고칠 수 없음', upd.length === 0);
    const del = await rows('delete from public.trips where id = $1 returning id', [tripA]);
    check('B는 A의 여행을 지울 수 없음', del.length === 0);
    check(
      'B는 A의 여행에 대화를 넣을 수 없음',
      await fails(`insert into public.trip_messages (trip_id, role, content) values ($1, 'user', '끼어들기')`, [tripA]),
    );
    check('B는 남의 이름으로 여행을 만들 수 없음', await fails(`insert into public.trips (user_id, title) values ($1, 'x')`, [A]));
    check('B는 영상 표를 읽을 수 없음', await fails('select * from public.videos'));
    check('B는 AI 호출 기록을 읽을 수 없음', await fails('select * from public.ai_calls'));
  });

  await as('authenticated', A, async () => {
    check('A는 자기 여행을 읽음', (await rows('select * from public.trips where id = $1', [tripA])).length === 1);
    check('A는 자기 대화를 읽음', (await rows('select * from public.trip_messages where trip_id = $1', [tripA])).length === 1);
    check(
      'A도 수정 횟수는 직접 못 바꿈',
      await fails('update public.trips set edits_used = 0, edits_limit = 999 where id = $1', [tripA]),
    );
    check('A도 저장된 일정·대화는 직접 못 바꿈(5.1, 서버만 씀)', await fails(`update public.trips set plan = '{}'::jsonb, state = '{}'::jsonb, chat = '[]'::jsonb where id = $1`, [tripA]));
    check('A도 일정을 채운 채로 여행을 만들 수 없음', await fails(`insert into public.trips (title, plan) values ('x', '{}'::jsonb)`));
    check('A도 수정 게이지는 직접 못 바꿈', await fails('update public.trips set gauge_used_krw = 0, gauge_limit_krw = 99999 where id = $1', [tripA]));
    check('A는 게이지를 채운 채로 여행을 만들 수 없음', await fails(`insert into public.trips (title, gauge_limit_krw) values ('x', 99999)`));
    check('A는 담은 여행 원본(copied_from)을 직접 넣을 수 없음(5.3, 서버만)', await fails(`insert into public.trips (title, copied_from) values ('x', $1)`, [tripA]));
    check('A도 담은 여행 원본은 직접 못 바꿈', await fails('update public.trips set copied_from = $1 where id = $1', [tripA]));
    check('A는 게이지 차감 함수를 부를 수 없음', await fails('select * from public.use_trip_gauge($1, $2, 10)', [tripA, A]));
    check('A도 회원번호는 직접 못 바꿈',await fails(`update public.profiles set kakao_id = '9' where id = $1`, [A]));
    check(
      'AI 답(assistant)은 사용자가 직접 못 넣음',
      await fails(`insert into public.trip_messages (trip_id, role, content) values ($1, 'assistant', '가짜 답')`, [tripA]),
    );
  });

  await as('anon', null, async () => {
    check('비로그인은 여행 표를 읽을 수 없음', await fails('select * from public.trips'));
    check('비로그인은 프로필 표를 읽을 수 없음', await fails('select * from public.profiles'));
  });

  // 신고 3명이면 장소 자동 숨김
  const [place] = await rows(
    `insert into public.places (provider, provider_place_id, name) values ('kakao', '123', '테스트 식당') returning id`,
  );
  const [c] = await rows(`insert into auth.users (raw_user_meta_data) values ('{"sub":"3003"}') returning id`);
  for (const [i, u] of [A, B].entries()) {
    await as('authenticated', u, () => rows(`insert into public.reports (place_id, reason) values ($1, 'closed')`, [place.id]));
    const [p] = await rows('select hidden from public.places where id = $1', [place.id]);
    check(`신고 ${i + 1}명일 땐 숨기지 않음`, p.hidden === false);
  }
  await as('authenticated', A, async () => {
    check('같은 사람이 같은 장소를 두 번 신고할 수 없음', await fails(`insert into public.reports (place_id, reason) values ($1, 'closed')`, [place.id]));
  });
  await as('authenticated', c.id as string, () => rows(`insert into public.reports (place_id, reason) values ($1, 'closed')`, [place.id]));
  const [hp] = await rows('select hidden from public.places where id = $1', [place.id]);
  check('서로 다른 3명이 신고하면 자동 숨김', hp.hidden === true);

  // 수집: 영상 잡기 함수
  await as('service_role', null, async () => {
    await rows(`insert into public.videos (id, city, title) values ('v1', '제주', '제주 브이로그'), ('v2', '제주', '제주 2')`);
    const [v] = await rows('select * from public.claim_next_video()');
    check('수집: 대기 영상을 하나 잡음', v?.id === 'v1' && v?.status === 'processing');
    const [v2] = await rows('select * from public.claim_next_video()');
    check('수집: 다음 호출은 다른 영상을 잡음', v2?.id === 'v2');
    const status = await rows(`select * from public.collect_city_status() where city = '제주'`);
    check('수집 현황: 22개 도시 중 제주 대기 2개', status[0]?.queued === 2);
    check('수집 도시 22곳', (await rows('select count(*)::int as n from public.collect_cities'))[0].n === 22);
  });
  await as('authenticated', A, async () => {
    check('사용자는 수집 함수를 부를 수 없음', await fails('select * from public.claim_next_video()'));
  });

  // 장소 연결(2.6)·환율(2.9)·API 사용량: 서버만
  await as('service_role', null, async () => {
    await rows(`insert into public.video_places (video_id, place_order, name_ko) values ('v1', 1, '금능해장국'), ('v1', 2, '없는곳')`);
    const [vp] = await rows(`select match_status from public.video_places where video_id = 'v1' and place_order = 1`);
    check('장소 연결: 새 줄은 대기(pending)', vp?.match_status === 'pending');
    await rows(`update public.video_places set match_status = 'unmatched', match_note = '검색 결과 없음' where name_ko = '없는곳'`);
    const un = await rows('select name_ko, city from public.unmatched_video_places');
    check('못 찾은 장소만 목록에 보임', un.length === 1 && un[0].name_ko === '없는곳' && un[0].city === '제주');
    check('연결 상태는 정해진 값만', await fails(`update public.video_places set match_status = 'maybe'`));
    await rows(`update public.video_places set match_status = 'skipped', match_note = '일반 명칭' where name_ko = '없는곳'`);
    check('제외한 장소는 못 찾은 목록에 안 보임', (await rows('select 1 from public.unmatched_video_places')).length === 0);
    const [u1] = await rows(`select public.bump_api_usage('google_text_search', 2) as n`);
    const [u2] = await rows(`select public.bump_api_usage('google_text_search', 1) as n`);
    check('API 하루 호출 수가 쌓임', u1.n === 2 && u2.n === 3);
    await rows(`insert into public.places (provider, provider_place_id, name, lat, lng, fetched_at) values ('google', 'g1', '센소지', 35.7, 139.79, now() - interval '31 days'), ('google', 'g2', '시부야', 35.6, 139.7, now())`);
    const [ex] = await rows('select public.expire_google_place_cache() as n');
    const [g1] = await rows(`select lat from public.places where provider_place_id = 'g1'`);
    check('30일 지난 구글 좌표만 지움', ex.n === 1 && g1.lat === null);
    await rows(`insert into public.exchange_rates (date, currency, rate_krw) values ('2026-12-07', 'JPY', 9.03)`);
    check('환율 0 이하는 거부', await fails(`insert into public.exchange_rates (date, currency, rate_krw) values ('2026-12-07', 'USD', 0)`));
    // 수정 게이지(4.9): 서버가 상한을 정하고 쓴 원가를 더함
    await rows('update public.trips set gauge_limit_krw = 120 where id = $1', [tripA]);
    // 담기(5.3): 같은 사람·같은 원본은 지우지 않은 담은 여행이 하나만, 지우면 다시 담을 수 있음
    const [copy] = await rows(`insert into public.trips (user_id, title, copied_from, status) values ($1, 'B가 담은 여행', $2, 'ready') returning id`, [B, tripA]);
    check('담기: 같은 원본을 두 번 담을 수 없음', await fails(`insert into public.trips (user_id, title, copied_from) values ($1, 'x', $2)`, [B, tripA]));
    await rows(`update public.trips set status = 'archived' where id = $1`, [copy.id]);
    check('담기: 지운 뒤엔 다시 담을 수 있음', (await rows(`insert into public.trips (user_id, title, copied_from) values ($1, 'y', $2) returning id`, [B, tripA])).length === 1);
    check('담기: 다른 사람은 같은 원본을 따로 담음', (await rows(`insert into public.trips (user_id, title, copied_from) values ($1, 'z', $2) returning id`, [A, tripA])).length === 1);
    await Promise.all([rows('select * from public.use_trip_gauge($1, $2, 45.5)', [tripA, A]), rows('select * from public.use_trip_gauge($1, $2, 50)', [tripA, A])]);
    const [g] = await rows('select * from public.use_trip_gauge($1, $2, 40)', [tripA, A]);
    check('게이지: 쓴 원가가 빠짐없이 쌓이고 상한을 넘을 수 있음', Number(g?.used_krw) === 135.5 && Number(g?.limit_krw) === 120);
    check('게이지: 남의 여행에는 안 더해짐', (await rows('select * from public.use_trip_gauge($1, $2, 10)', [tripA, B])).length === 0);
    // AI 호출 기록과 비용 상한 합계(3.6)
    await rows(
      `insert into public.ai_calls (user_id, provider, model, purpose, input_tokens, output_tokens, cost_usd, cost_krw, created_at) values
        ($1, 'anthropic', 'claude-sonnet-5-5', 'plan', 10000, 3000, 0.05, 33, now()),
        ($2, 'openai', 'gpt-6.1-terra', 'conditions', 4000, 300, 0.0055, 7.3, now()),
        ($1, 'openai', 'gpt-6.1-terra', 'edit', 20000, 3000, 0.035, 46.2, now() - interval '2 days')`,
      [A, B],
    );
    const [all] = await rows(`select public.ai_cost_krw(now() - interval '1 day') as n`);
    const [mine] = await rows(`select public.ai_cost_krw(now() - interval '1 day', $1) as n`, [A]);
    check('비용 합계: 기간 안 전체·사용자별로 더함', Number(all.n) === 40.3 && Number(mine.n) === 33);
  });
  await as('authenticated', A, async () => {
    check('사용자는 못 찾은 장소 목록을 볼 수 없음', await fails('select * from public.unmatched_video_places'));
    check('사용자는 환율 표를 직접 읽지 않음', await fails('select * from public.exchange_rates'));
    check('사용자는 API 사용량을 못 바꿈', await fails(`select public.bump_api_usage('x', 1)`));
    check('사용자는 AI 비용 합계를 못 봄', await fails(`select public.ai_cost_krw(now())`));
  });
  await as('anon', null, async () => {
    check('비로그인은 장소 표를 읽을 수 없음', await fails('select * from public.places'));
  });

  // 복원 뒤 번호 맞추기: id를 직접 넣으면 번호 생성기가 뒤처짐
  await as('service_role', null, async () => {
    await rows(`insert into public.youtube_searches (id, city, query) values (500, '제주', '복원 테스트')`);
    check('복원 전: 번호가 뒤처져 새 줄이 부딪힐 수 있음', ((await rows(`select nextval(pg_get_serial_sequence('public.youtube_searches', 'id'))::int as n`))[0].n as number) < 500);
    await rows('select * from public.sync_identity_sequences()');
    const [ins] = await rows(`insert into public.youtube_searches (city, query) values ('제주', '복원 뒤') returning id`);
    check('복원 뒤 번호 맞추기: 새 줄은 가장 큰 id 다음 번호', Number((ins as { id: unknown }).id) === 501);
  });
  await as('authenticated', A, async () => {
    check('사용자는 번호 맞추기 함수를 부를 수 없음', await fails('select * from public.sync_identity_sequences()'));
  });

  // 취향 기억(5.4): 서버만 쓰고, 사용자는 본인 것 읽기·지우기만
  await as('service_role', null, async () => {
    await rows(
      `insert into public.user_preferences (user_id, category, content, source, key, trip_id, chat_index) values
        ($1, 'food_avoid', '해산물 안 먹음', 'said', 'food_avoid:해산물', $3, 0),
        ($1, 'pace', '하루 3곳 이하', 'said', 'pace:하루3곳', null, null),
        ($2, 'mobility', '오래 걷기 싫음', 'said', 'mobility:걷기', null, null)`,
      [A, B, tripA],
    );
    check('취향: 같은 키는 한 사람에 하나', await fails(`insert into public.user_preferences (user_id, category, content, source, key) values ($1, 'food_avoid', '해산물', 'said', 'food_avoid:해산물')`, [A]));
    check('취향: 정해진 분류만', await fails(`insert into public.user_preferences (user_id, category, content, source, key) values ($1, 'health', '당뇨', 'said', 'health:x')`, [A]));
    check('취향: 내용은 40자까지', await fails(`insert into public.user_preferences (user_id, category, content, source, key) values ($1, 'food', $2, 'said', 'food:long')`, [A, '가'.repeat(41)]));
    await rows(
      `insert into public.user_events (user_id, trip_id, kind, place_id, category) values ($1, $2, 'place_removed', $3, '미술관'), ($1, $2, 'booking_click', null, null)`,
      [A, tripA, place.id],
    );
    await rows(`insert into public.user_events (user_id, kind, created_at) values ($1, 'trip_created', now() - interval '13 months')`, [A]);
    check('행동 기록: 정해진 종류만', await fails(`insert into public.user_events (user_id, kind) values ($1, 'clicked')`, [A]));
    const [purged] = await rows('select public.purge_old_user_events() as n');
    check('행동 기록: 1년 지난 줄만 지움', purged.n === 1 && (await rows('select 1 from public.user_events where user_id = $1', [A])).length === 2);
    await rows(`update public.profiles set dismissed_pref_keys = '{interests:미술관}' where id = $1`, [A]);
    await rows('update public.trips set prefs_synced_chat_count = 4 where id = $1', [tripA]);
  });
  await as('authenticated', B, async () => {
    check('B는 A의 취향을 읽을 수 없음', (await rows('select * from public.user_preferences where user_id = $1', [A])).length === 0);
    check('B는 A의 취향을 지울 수 없음(0줄)', (await rows('delete from public.user_preferences where user_id = $1 returning id', [A])).length === 0);
  });
  await as('authenticated', A, async () => {
    const mine = await rows('select user_id from public.user_preferences');
    check('A는 자기 취향만 읽음', mine.length === 2 && mine.every((r) => r.user_id === A));
    check('A도 취향을 직접 넣을 수 없음', await fails(`insert into public.user_preferences (user_id, category, content, source, key) values ($1, 'food', '노포', 'said', 'food:노포')`, [A]));
    check('A도 취향을 직접 고칠 수 없음', await fails(`update public.user_preferences set content = '해산물 좋아함' where user_id = $1`, [A]));
    const del = await rows(`delete from public.user_preferences where key = 'pace:하루3곳' returning id`);
    check('A는 자기 취향 하나를 지움', del.length === 1);
    check('A는 행동 기록을 읽을 수 없음', await fails('select * from public.user_events'));
    check('A는 행동 기록을 넣을 수 없음', await fails(`insert into public.user_events (user_id, kind) values ($1, 'booking_click')`, [A]));
    check('A는 행동 기록 지우기 함수를 부를 수 없음', await fails('select public.purge_old_user_events()'));
    const [p] = await rows('update public.profiles set personalization_enabled = false where id = $1 returning personalization_enabled', [A]);
    check('A는 취향 기억을 끌 수 있음', p?.personalization_enabled === false);
    check('A도 지운 추정 키는 직접 못 바꿈', await fails(`update public.profiles set dismissed_pref_keys = '{}' where id = $1`, [A]));
    const [t] = await rows('update public.trips set prefs_off = true where id = $1 returning prefs_off', [tripA]);
    check('A는 이번 여행만 취향을 끌 수 있음', t?.prefs_off === true);
    check('A도 취향 정리 위치는 직접 못 바꿈', await fails('update public.trips set prefs_synced_chat_count = 0 where id = $1', [tripA]));
  });
  await as('authenticated', B, async () => {
    check('B는 A의 여행 취향 끄기를 못 바꿈', (await rows('update public.trips set prefs_off = false where id = $1 returning id', [tripA])).length === 0);
  });
  await as('anon', null, async () => {
    check('비로그인은 취향 표를 읽을 수 없음', await fails('select * from public.user_preferences'));
    check('비로그인은 행동 기록을 읽을 수 없음', await fails('select * from public.user_events'));
  });
  // 계정을 지우면 취향·행동 기록도 같이 사라짐
  await rows('delete from auth.users where id = $1', [A]);
  const [left] = await rows(
    `select (select count(*) from public.user_preferences where user_id = $1)::int + (select count(*) from public.user_events where user_id = $1)::int as n`,
    [A],
  );
  check('계정을 지우면 취향·행동 기록도 지워짐', left.n === 0);
  check('남의 취향은 그대로', (await rows('select 1 from public.user_preferences where user_id = $1', [B])).length === 1);

  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
