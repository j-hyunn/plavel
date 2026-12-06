import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Flag, Share2 } from 'lucide-react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { EditRequestBar } from './EditRequestBar';
import { ReportForm } from './ReportForm';
import { ShareForm } from './ShareForm';
import { Toast } from './Toast';

const meta = { title: '컴포넌트/수정·신고·공유', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** 결과 화면 아래 늘 붙어 있는 바. 남은 수정 횟수를 항상 보여 주고, 다 쓰면 "횟수 늘리기"로 바뀝니다. */
export const 수정_요청_바: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-3">
      <EditRequestBar remaining={3} total={5} />
      <EditRequestBar remaining={0} total={2} />
      <EditRequestBar remaining={null} />
    </div>
  ),
};

/** 대화상자. 모바일 웹은 아래 시트, 데스크톱은 가운데 창. */
export const 대화상자: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Button onClick={() => setOpen(true)}>열기</Button>
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title="2일차를 다시 짤까요?"
          description="수정 1회를 써요. 다른 날 일정은 그대로예요."
          actions={<><Button variant="secondary" onClick={() => setOpen(false)}>취소</Button><Button onClick={() => setOpen(false)}>다시 짜기</Button></>}
        />
      </>
    );
  },
};

/** 장소 카드의 "정보가 틀려요". 이유 고르고 신고하기, 두 번 누르면 끝. */
export const 정보가_틀려요: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [toast, setToast] = useState(false);
    return (
      <>
        <Button variant="secondary" icon={<Flag />} onClick={() => setOpen(true)}>정보가 틀려요</Button>
        <Dialog open={open} onClose={() => setOpen(false)} title="정보가 틀려요" description="신고가 쌓이면 확인할 때까지 추천에서 빼요.">
          <ReportForm place="텐동 마사루" onCancel={() => setOpen(false)} onSubmit={() => { setOpen(false); setToast(true); }} />
        </Dialog>
        <Toast open={toast} onClose={() => setToast(false)}>신고를 받았어요. 고마워요!</Toast>
      </>
    );
  },
};

/** 공유 창과 복사 알림. 공유는 보기 전용, 로그인 없이 열립니다. */
export const 공유: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [toast, setToast] = useState(false);
    return (
      <>
        <Button icon={<Share2 />} onClick={() => setOpen(true)}>공유</Button>
        <Dialog open={open} onClose={() => setOpen(false)} title="친구에게 보내기">
          <ShareForm url="https://plavel.app/t/tokyo-3n4d-x8f2" onCopied={() => setToast(true)} />
        </Dialog>
        <Toast open={toast} onClose={() => setToast(false)}>링크를 복사했어요</Toast>
      </>
    );
  },
};
