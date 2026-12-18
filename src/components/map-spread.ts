/**
 * 지도 핀 겹침 풀기. 화면 좌표(px)로 MIN_GAP보다 가까운 핀끼리 묶어, 묶음 가운데를 중심으로 원 위에 고르게 벌립니다.
 * 핀 좌표는 그대로 두고 그림만 옮기므로(CSS transform) 확대하면 제자리로 돌아갑니다. SDK와 무관한 순수 계산.
 */
export type Pixel = { x: number; y: number };

/** 핀 지름(32, 고른 핀 40) 정도. 이보다 가까우면 번호가 가려짐 */
export const MIN_GAP = 34;

/** 핀마다 옮길 거리(px). 안 겹치면 {0,0}. pixels 순서(=핀 번호 순)대로 원 위 12시부터 시계 방향 */
export function spreadPins(pixels: Pixel[], gap = MIN_GAP): Pixel[] {
  const parent = pixels.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < pixels.length; i++)
    for (let j = i + 1; j < pixels.length; j++)
      if (Math.hypot(pixels[i].x - pixels[j].x, pixels[i].y - pixels[j].y) < gap) parent[root(j)] = root(i);

  const groups = new Map<number, number[]>();
  pixels.forEach((_, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), i]));

  const out = pixels.map(() => ({ x: 0, y: 0 }));
  for (const members of groups.values()) {
    const n = members.length;
    if (n < 2) continue;
    const cx = members.reduce((s, i) => s + pixels[i].x, 0) / n;
    const cy = members.reduce((s, i) => s + pixels[i].y, 0) / n;
    // 이웃한 두 핀 사이(현의 길이)가 gap이 되는 반지름
    const r = gap / (2 * Math.sin(Math.PI / n));
    members.forEach((i, k) => {
      const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
      out[i] = { x: Math.round(cx + r * Math.cos(a) - pixels[i].x), y: Math.round(cy + r * Math.sin(a) - pixels[i].y) };
    });
  }
  return out;
}

/** 웹 메르카토르 화면 좌표(구글: 256 × 2^zoom 세계). 같은 지도 안 핀끼리의 거리만 쓰므로 원점은 상관없음 */
export function mercatorPixel(lat: number, lng: number, zoom: number): Pixel {
  const scale = 256 * 2 ** zoom;
  const s = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
}
