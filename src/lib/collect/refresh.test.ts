import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { splitRefresh } from './refresh';
import { toFoundVideo } from './youtube';

const v = (id: string, privacyStatus: string | null = 'public') => ({
  ...toFoundVideo({ id, snippet: { title: `새 제목 ${id}`, channelTitle: '채널' }, status: { privacyStatus: privacyStatus ?? undefined } }),
  privacyStatus,
});

describe('유튜브 API 값 30일 규칙(4.6b)', () => {
  it('돌아온 영상은 고치고, 목록에 없거나 비공개면 지움. 일부 공개는 남김', () => {
    const r = splitRefresh(['a', 'b', 'c', 'd'], [v('a'), v('c', 'private'), v('d', 'unlisted')]);
    assert.deepEqual(r.update.map((x) => x.id), ['a', 'd']);
    assert.equal(r.update[0].title, '새 제목 a');
    assert.deepEqual(r.remove, ['b', 'c']);
    assert.equal(r.heldBack, 0);
  });

  it('10개 이상에서 절반 넘게 사라졌다고 나오면 API 문제로 보고 지우지 않음', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `v${i}`);
    const r = splitRefresh(ids, [v('v0'), v('v1'), v('v2')]);
    assert.deepEqual(r.remove, []);
    assert.equal(r.heldBack, 7);
    assert.equal(r.update.length, 3);
  });

  it('조회수·좋아요 수는 저장 모양에 없음', () => {
    const f = toFoundVideo({ id: 'x', snippet: { title: 't' }, contentDetails: { duration: 'PT5M' } });
    assert.equal(f.durationSeconds, 300);
    assert.ok(!('viewCount' in f) && !('likeCount' in f));
  });
});
