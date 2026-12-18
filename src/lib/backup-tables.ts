/** 백업·복원이 함께 쓰는 목록. 서버 전용 코드가 없어 스크립트에서도 불러올 수 있습니다. */
export const BACKUP_BUCKET = 'backups';

/**
 * 백업할 표. key는 정렬·복원 기준 열(여러 열이면 쉼표로). 복원할 때 이 순서대로 넣습니다(먼저 있어야 하는 표가 앞).
 * auth.users(로그인 계정)는 Supabase가 관리하므로 여기 없습니다. 복원 시 프로필은 같은 계정이 있을 때만 들어갑니다.
 */
export const BACKUP_TABLES = [
  { table: 'collect_cities', key: 'city' },
  { table: 'youtube_searches', key: 'id' },
  { table: 'videos', key: 'id' },
  { table: 'places', key: 'id' },
  { table: 'video_places', key: 'id' },
  { table: 'profiles', key: 'id' },
  { table: 'trips', key: 'id' },
  { table: 'trip_messages', key: 'id' },
  { table: 'user_preferences', key: 'id' },
  { table: 'user_events', key: 'id' },
  { table: 'reports', key: 'id' },
  { table: 'payments', key: 'id' },
  { table: 'exchange_rates', key: 'date,currency' },
  { table: 'api_usage', key: 'day,api' },
] as const;
