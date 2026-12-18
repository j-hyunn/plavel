import Link from 'next/link';
import { Button, EmptyState } from '@/components';

/** 공유를 끈 주소·지운 여행·없는 주소(WBS 5.2) */
export default function SharedTripNotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg">
      <EmptyState
        illustration="error"
        title="볼 수 없는 일정이에요"
        description="공유가 끝났거나 지운 여행이에요. 링크를 보낸 분께 다시 받아 주세요."
        action={
          <Button asChild>
            <Link href="/">Plavel에서 여행 짜기</Link>
          </Button>
        }
      />
    </main>
  );
}
