/**
 * 지도에 그릴 경로 선(WBS 4.2). 브라우저에서도 씁니다.
 * - 구글 Routes API는 encoded polyline(정밀도 1e5)으로 주고, 카카오는 [lng, lat] 점 목록으로 줍니다.
 * - 화면에는 [lng, lat] 점 목록 하나로 맞추고, 너무 많은 점은 솎아서 응답을 가볍게 합니다.
 * 약관: 카카오 경로 결과와 구글 경로 선은 DB에 저장하지 않습니다(일정을 저장할 땐 withoutRoutePaths로 뺌, plan.ts).
 */

/** 구글 encoded polyline → [lng, lat] 목록. 깨진 글자를 만나면 그때까지 읽은 점만 돌려줍니다. */
export function decodePolyline(encoded: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    for (;;) {
      if (i >= encoded.length) return null;
      const b = encoded.charCodeAt(i++) - 63;
      if (b < 0 || b > 63) return null;
      result |= (b & 0x1f) << shift;
      shift += 5;
      if (b < 0x20) break;
    }
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    const dLat = next();
    const dLng = next();
    if (dLat == null || dLng == null) break;
    lat += dLat;
    lng += dLng;
    out.push([lng / 1e5, lat / 1e5]);
  }
  return out;
}

/** 점이 max개를 넘으면 고르게 솎습니다(처음·끝은 남김). 좌표는 소수 5자리(약 1m)로 줄입니다. */
export function thinPath(points: Array<[number, number]>, max = 150): Array<[number, number]> {
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  const pick =
    points.length <= max
      ? points
      : Array.from({ length: max }, (_, k) => points[Math.round((k * (points.length - 1)) / (max - 1))]);
  return pick.map(([x, y]) => [round(x), round(y)]);
}
