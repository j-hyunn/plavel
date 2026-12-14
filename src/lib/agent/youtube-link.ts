/**
 * 대화에 붙여 넣은 유튜브 링크 찾기(순수 함수, 화면·서버 공통).
 * youtube.com/watch?v=, youtu.be/, /shorts/, /live/, /embed/, m.youtube.com, music.youtube.com 모양을 읽습니다.
 */

/** 한 번에 읽는 영상 수 상한(영상 1개 Gemini 약 34원 + 장소 찾기) */
export const MAX_USER_VIDEOS = 2;

const ID = '([A-Za-z0-9_-]{11})';
const PATTERNS = [
  new RegExp(`(?:https?://)?(?:www\\.|m\\.|music\\.)?youtube\\.com/watch\\?[^\\s]*?\\bv=${ID}`, 'g'),
  new RegExp(`(?:https?://)?(?:www\\.|m\\.)?youtube\\.com/(?:shorts|live|embed)/${ID}`, 'g'),
  new RegExp(`(?:https?://)?youtu\\.be/${ID}`, 'g'),
];

/** 글 속 유튜브 영상 ID(나온 순서, 중복 없이, 최대 MAX_USER_VIDEOS개) */
export function youtubeIdsIn(text: string): string[] {
  const found: Array<{ at: number; id: string }> = [];
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) found.push({ at: m.index ?? 0, id: m[1] });
  }
  const ids = [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.id))];
  return ids.slice(0, MAX_USER_VIDEOS);
}

/** 링크를 뺀 나머지 말(AI에 주소 글자 대신 "영상" 한 단어만 보이게) */
export function withoutYoutubeLinks(text: string): string {
  let out = text;
  for (const re of PATTERNS) out = out.replace(re, '(영상)');
  return out.replace(/\s+/g, ' ').trim();
}
