import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Flag, Share2 } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from './ui/dialog';
import { Toaster, toast } from './ui/sonner';
import { EditRequestBar } from './EditRequestBar';
import { ReportForm } from './ReportForm';
import { ShareForm } from './ShareForm';

const meta = { title: '컴포넌트/수정·신고·공유', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** 모바일 결과 화면 아래 늘 붙어 있는 바. 남은 수정 게이지를 항상 보여 주고, 다 쓰면 "게이지 늘리기"로 바뀝니다. 보낸 뒤엔 스피너와 지금 하는 일. */
export const 수정_요청_바: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-3">
      <EditRequestBar usage={{ remaining: 720, total: 1000 }} onSend={(t) => toast(`보냄: ${t}`)} />
      <EditRequestBar usage={{ remaining: 150, total: 1000 }} />
      <EditRequestBar usage={{ remaining: 0, total: 1000 }} />
      {/* 보낸 요청을 처리하는 중: 결과 화면을 연 채로 스피너와 지금 하는 일 */}
      <EditRequestBar usage={{ remaining: 720, total: 1000 }} busy busyLabel="고칠 날을 다시 짜는 중" />
      <Toaster />
    </div>
  ),
};

/** 대화상자 (shadcn Dialog). 모바일 웹은 아래 시트, 데스크톱은 가운데 창. 포커스가 안에 갇히고 Esc로 닫힙니다. */
export const 대화상자: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogTrigger asChild><Button>열기</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>2일차를 다시 짤까요?</DialogTitle>
          <DialogDescription>수정 1회를 써요. 다른 날 일정은 그대로예요.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">취소</Button></DialogClose>
          <DialogClose asChild><Button>다시 짜기</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

/** 장소 카드의 "정보가 틀려요". 이유 고르고 신고하기, 두 번 누르면 끝. */
export const 정보가_틀려요: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button variant="outline"><Flag />정보가 틀려요</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>정보가 틀려요</DialogTitle>
              <DialogDescription>신고가 쌓이면 확인할 때까지 추천에서 빼요.</DialogDescription>
            </DialogHeader>
            <ReportForm place="텐동 마사루" onCancel={() => setOpen(false)} onSubmit={() => { setOpen(false); toast.success('신고를 받았어요. 고마워요!'); }} />
          </DialogContent>
        </Dialog>
        <Toaster />
      </>
    );
  },
};

/** 공유 창과 복사 알림(sonner). 공유는 보기 전용, 로그인 없이 열립니다. */
export const 공유: Story = {
  render: () => (
    <>
      <Dialog defaultOpen>
        <DialogTrigger asChild><Button><Share2 />공유</Button></DialogTrigger>
        <DialogContent>
          <DialogHeader><DialogTitle>친구에게 보내기</DialogTitle></DialogHeader>
          <ShareForm url="https://plavel.me/t/Tk7mQx2pRb9a" title="도쿄 3박 4일 여행" onStop={() => toast('공유를 껐어요')} />
        </DialogContent>
      </Dialog>
      <Toaster />
    </>
  ),
};

/** 공유 주소를 만드는 중 */
export const 공유_만드는_중: Story = {
  render: () => <ShareForm url={null} />,
};

/** 알림(토스트). 앱 맨 바깥에 <Toaster /> 하나, 어디서든 toast() 로 띄웁니다. */
export const 알림: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => toast('일정을 저장했어요')}>기본</Button>
      <Button variant="outline" onClick={() => toast.success('링크를 복사했어요', { description: '카톡이나 메시지에 붙여 넣어 보세요' })}>성공 + 설명</Button>
      <Button variant="outline" onClick={() => toast.info('수정 요청은 2번 남았어요')}>안내</Button>
      <Button variant="outline" onClick={() => toast.warning('라멘 이치란은 곧 마감이에요', { description: '21:00 마감, 도착 예정 20:40' })}>주의</Button>
      <Button variant="outline" onClick={() => toast.error('연결이 끊겼어요', { action: { label: '다시 시도', onClick: () => toast('다시 보내는 중이에요') } })}>오류 + 버튼</Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.promise(new Promise((r) => setTimeout(r, 1500)), { loading: '일정을 저장하는 중이에요', success: '일정을 저장했어요', error: '저장하지 못했어요' })
        }
      >
        불러오는 중
      </Button>
      <Toaster />
    </div>
  ),
};
