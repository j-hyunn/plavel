import type { Metadata } from 'next';
import Link from 'next/link';
import { A, DocTitle, List, P, Section } from '../doc';
import { OPERATOR } from '../operator';

export const metadata: Metadata = { title: '이용약관' };

/**
 * 이용약관(WBS 6.2 초안, 4.6a 임시 게시). 가격·환불 규칙은 docs/service/product/pricing.md 기준.
 * 유튜브 정책 III.A.1: YouTube 서비스 약관 링크와 "이용자는 이에 동의함"이 꼭 있어야 함.
 * 전문가 확인(7.4) 뒤 7.6에서 바꿔 게시합니다.
 */
export default function TermsPage() {
  return (
    <article>
      <DocTitle title="이용약관" effective="2026년 12월 17일" other={{ href: '/en/terms', label: 'English' }} />

      <Section title="제1조 (목적)">
        <P>
          이 약관은 {OPERATOR.name}(이하 &ldquo;운영자&rdquo;)가 제공하는 {OPERATOR.service}(이하 &ldquo;서비스&rdquo;)의 이용 조건과 절차, 운영자와 이용자의
          권리·의무를 정합니다.
        </P>
      </Section>

      <Section title="제2조 (서비스 내용)">
        <P>
          서비스는 이용자가 대화로 말한 여행 조건을 바탕으로 AI가 날짜별 일정, 지도 동선, 예산 추정, 예약 사이트 검색 링크를 만들어 주는 웹 서비스입니다.
        </P>
        <List
          items={[
            '장소는 카카오·Google 지도에서 확인된 곳과 공개된 유튜브 여행 영상에 나온 곳 중에서 고릅니다.',
            '영업시간, 가격, 이동 시간, 날씨, 환율은 외부 정보와 추정값이라 실제와 다를 수 있습니다. 방문·예약 전에 직접 확인해 주세요.',
            '항공·숙소·교통·투어 예약은 연결된 외부 사이트에서 이루어지며, 그 거래의 당사자는 이용자와 해당 사이트입니다.',
          ]}
        />
      </Section>

      <Section title="제3조 (가입과 계정)">
        <List
          items={[
            '카카오 계정으로 로그인해 가입합니다. 만 14세 미만은 가입할 수 없습니다.',
            '계정은 본인만 쓸 수 있고, 남에게 빌려주거나 팔 수 없습니다.',
            <>
              이용자는 언제든 탈퇴할 수 있습니다. 탈퇴하면 개인정보는{' '}
              <Link href="/privacy" className="text-link underline">
                개인정보처리방침
              </Link>
              에 따라 지웁니다.
            </>,
          ]}
        />
      </Section>

      <Section title="제4조 (무료 여행과 유료 상품)">
        <List
          items={[
            '카카오 계정 하나에 매달 무료 여행 1개를 드립니다. 매달 1일에 새로 생기며 다음 달로 넘어가지 않습니다.',
            '유료 상품은 여행 1개 단위로 팔고, 상품마다 그 여행을 고칠 수 있는 양(수정 게이지)이 다릅니다. 가격과 포함 내용은 결제 화면에 표시합니다.',
            '수정 게이지는 일정을 실제로 고쳤을 때 쓴 만큼 줄어듭니다. 게이지를 다 쓰면 윗단계 상품으로 차액을 내고 올릴 수 있습니다.',
            '유료 상품은 결제 기능을 시작할 때부터 적용합니다.',
          ]}
        />
      </Section>

      <Section title="제5조 (청약철회와 환불)">
        <List
          items={[
            '유료 상품은 결제 즉시 일정 생성에 쓰이는 디지털 콘텐츠라, 「전자상거래 등에서의 소비자보호에 관한 법률」 제17조 제2항에 따라 제공이 시작된 뒤에는 청약철회가 제한될 수 있습니다. 이 사실은 결제 전에 결제 화면에서 알립니다.',
            '다만 결제 후 7일 안이고 그 여행의 수정 게이지를 쓰지 않았다면 전액 환불합니다. 이 환불은 카카오 계정당 한 달에 1번까지입니다.',
            '서비스 잘못으로 상품을 제대로 쓰지 못한 경우에는 위 조건과 관계없이 환불합니다.',
            '환불은 결제한 수단으로 돌려드리며, 카드사 사정에 따라 며칠 걸릴 수 있습니다.',
          ]}
        />
      </Section>

      <Section title="제6조 (이용자의 의무)">
        <P>이용자는 다음 행위를 해서는 안 됩니다.</P>
        <List
          items={[
            '자동화 도구로 서비스를 대량으로 부르거나 결과를 긁어 가는 행위',
            '서비스나 다른 이용자의 정상적인 이용을 방해하는 행위',
            '남의 개인정보나 권리를 침해하는 내용을 입력하는 행위',
            '법령이나 이 약관을 어기는 행위',
          ]}
        />
        <P>이를 어기면 운영자는 미리 알린 뒤 이용을 제한하거나 계정을 정지할 수 있습니다. 급한 경우에는 먼저 제한하고 바로 알립니다.</P>
      </Section>

      <Section title="제7조 (콘텐츠와 권리)">
        <List
          items={[
            '이용자가 입력한 대화와 만든 일정은 이용자의 것입니다. 운영자는 서비스 제공과 개선을 위해서만 씁니다.',
            '서비스의 화면, 디자인, 프로그램에 대한 권리는 운영자에게 있습니다.',
            '공유 링크로 일정을 공개하면 링크를 가진 누구나 그 일정을 볼 수 있습니다. 취향 정보는 공유 화면에 보이지 않습니다.',
          ]}
        />
      </Section>

      <Section title="제8조 (YouTube와 외부 서비스)">
        <P>
          서비스는 <strong className="text-fg">YouTube API Services</strong>를 이용해 공개된 여행 영상을 찾고, 추천 장소에 원래 영상으로 가는 링크를 붙입니다.{' '}
          <strong className="text-fg">이용자는 서비스를 이용함으로써 YouTube 서비스 약관에 동의합니다</strong>:{' '}
          <A href="https://www.youtube.com/t/terms">https://www.youtube.com/t/terms</A>
        </P>
        <P>
          YouTube API Services를 통한 정보 처리에는 Google 개인정보처리방침(<A href="https://policies.google.com/privacy">https://policies.google.com/privacy</A>)이
          적용됩니다. 영상과 그 내용에 대한 권리는 각 영상 제작자와 YouTube에 있습니다.
        </P>
        <P>지도·장소 정보는 카카오와 Google 지도, 환율은 ExchangeRate-API, 날씨는 기상청과 OpenWeather의 정보를 쓰며 각 서비스의 약관을 따릅니다.</P>
      </Section>

      <Section title="제9조 (서비스 변경과 중단)">
        <P>
          운영자는 서비스 내용을 바꾸거나 점검·장애·외부 서비스 중단 등으로 서비스를 잠시 멈출 수 있습니다. 미리 알 수 있는 경우에는 서비스 안에서 먼저 알립니다.
          유료 상품을 쓸 수 없게 되면 남은 상품에 대해 환불합니다.
        </P>
      </Section>

      <Section title="제10조 (책임의 제한)">
        <List
          items={[
            'AI가 만든 일정과 외부 정보는 참고용입니다. 운영자는 정보 오류로 생긴 손해에 대해 고의 또는 중대한 과실이 없는 한 책임지지 않습니다.',
            '외부 예약 사이트에서의 거래, 현지 사정(휴업·가격 변동·교통 지연 등)으로 생긴 손해는 해당 사업자와 이용자 사이의 문제입니다.',
            '이 조항은 관계 법령상 운영자가 책임을 면할 수 없는 경우에는 적용하지 않습니다.',
          ]}
        />
      </Section>

      <Section title="제11조 (약관 변경)">
        <P>
          약관을 바꾸면 시행 7일 전(이용자에게 불리한 변경은 30일 전)에 서비스 안에서 알립니다. 바뀐 약관에 동의하지 않으면 탈퇴할 수 있습니다.
        </P>
      </Section>

      <Section title="제12조 (분쟁 해결)">
        <P>
          이 약관은 대한민국 법을 따릅니다. 분쟁이 생기면 먼저 대화로 해결하도록 노력하고, 소송이 필요하면 「민사소송법」에 따른 관할 법원에서 다룹니다. 문의:{' '}
          <A href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</A>
        </P>
      </Section>

      <Section title="부칙">
        <P>이 약관은 2026년 12월 17일부터 시행합니다.</P>
      </Section>
    </article>
  );
}
