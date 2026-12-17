import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { instantQueries, interleave, MATCH_VIDEOS, QUEUE_MAX, READ_NOW, readCount } from './instant';
import type { FoundVideo } from './youtube';

const v = (id: string): FoundVideo => ({ id, title: id, channelId: null, channelTitle: null, publishedAt: null, durationSeconds: 600, thumbnailUrl: null });

describe('즉석 유튜브 검색(4.6c)', () => {
  it('검색어는 여행지마다 3개(브이로그·맛집·가볼만한곳)', () => {
    assert.deepEqual(instantQueries('교토'), ['교토 여행 브이로그', '교토 맛집', '교토 가볼만한곳']);
  });

  it('검색어별 결과를 번갈아 고르고, 이미 있는 영상·겹친 영상은 빼고 최대 개수까지', () => {
    const picked = interleave([[v('a1'), v('a2'), v('a3')], [v('b1'), v('a1'), v('b3')], [v('c1')]], new Set(['b1']), 5);
    assert.deepEqual(picked.map((x) => x.id), ['a1', 'c1', 'a2', 'a3', 'b3']);
    assert.equal(interleave([[v('a'), v('b')], []], new Set(), QUEUE_MAX).length, 2);
  });

  it('지금 읽을 수: 최대 2개, 읽어 둔 영상이 충분하거나 시간이 모자라면 0', () => {
    assert.equal(readCount(0, 8, 90_000), READ_NOW);
    assert.equal(readCount(0, 1, 90_000), 1);
    assert.equal(readCount(MATCH_VIDEOS - 1, 8, 90_000), 1);
    assert.equal(readCount(MATCH_VIDEOS, 8, 90_000), 0);
    assert.equal(readCount(0, 8, 50_000), 0);
  });
});
