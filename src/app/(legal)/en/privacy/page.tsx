import type { Metadata } from 'next';
import { A, DocTitle, List, P, Section, Table } from '../../doc';
import { OPERATOR } from '../../operator';

export const metadata: Metadata = { title: 'Privacy Policy' };

/**
 * 개인정보처리방침 영문판(유튜브 API 심사 검토자용). 내용은 한국어판(/privacy)과 같게 유지하고, 다르면 한국어판이 우선합니다.
 * 한국어판을 고치면 이 파일도 같이 고칩니다.
 */
export default function PrivacyEnPage() {
  return (
    <article lang="en">
      <DocTitle title="Privacy Policy" effective="December 17, 2026" effectiveLabel="Effective" other={{ href: '/privacy', label: '한국어' }} />
      <div className="mt-6 flex flex-col gap-3">
        <P>
          Plavel (&ldquo;we&rdquo;) establishes this Privacy Policy under the Personal Information Protection Act of the Republic of
          Korea to protect users&rsquo; personal information and handle related concerns promptly.
        </P>
        <P>This is an English translation for convenience. If it differs from the Korean version, the Korean version prevails.</P>
      </div>

      <Section title="1. Information we process and why">
        <P>We process only the minimum personal information needed for the purposes below. We do not collect email addresses, phone numbers or real names.</P>
        <Table
          head={['Information', 'Purpose', 'How we collect it']}
          rows={[
            ['Kakao member ID, nickname, profile picture', 'Sign-in, identifying users, managing free trips', 'Received from Kakao with your consent when you sign in with Kakao'],
            ['Trip conversations, trip conditions (destination, dates, travelers, budget, etc.), generated itineraries', 'Creating and editing AI itineraries, saving your trips', 'Entered by you in the chat'],
            ['YouTube video URLs you paste into the chat', 'Finding places in the video and adding them to your itinerary', 'Entered by you in the chat'],
            ['Preferences (lasting preferences summarized from conversations, e.g. "I don’t eat seafood")', 'Personalizing recommendations for your next trips', 'Summarized automatically from conversations'],
            ['In-service actions (editing itineraries, removing or saving places, clicking booking links)', 'Personalization, service improvement', 'Generated automatically while you use the service'],
            ['Usage records (page views, clicks, session replay with input fields masked), device and browser information', 'Service improvement, troubleshooting', 'Generated automatically while you use the service'],
            ['Payment records (product, amount, order number, payment status)', 'Payments, refunds, legally required records', 'When you purchase a paid product'],
            ['"Wrong information" reports, and contact details you choose to leave for a reply', 'Correcting place information, answering inquiries', 'Entered by you in the report form'],
            ['Access logs (IP address, access time), sign-in cookies', 'Security, preventing abuse, troubleshooting', 'Generated automatically while you use the service'],
          ]}
        />
        <P>
          We do not store sensitive information such as health, religion or political views. If a conversation mentions companions&rsquo; names or ages, we keep only
          what is needed to plan the trip (e.g. &ldquo;two children&rdquo;).
        </P>
      </Section>

      <Section title="2. Retention">
        <List
          items={[
            'Kakao member information: until you delete your account',
            'Trip conversations, conditions and itineraries: until you delete the trip or your account',
            'Preferences: until you delete them, turn off preference memory, or delete your account',
            'In-service action records: 1 year',
            'Usage records: 1 year',
            'Access logs: at least 3 months (per the security measures standard of the Personal Information Protection Act), destroyed once no longer needed for security',
            'Payment records: as required by the Act on the Consumer Protection in Electronic Commerce — contracts, withdrawals, payments and delivery for 5 years; consumer complaints and disputes for 3 years',
          ]}
        />
      </Section>

      <Section title="3. Processors and international transfers">
        <P>We entrust personal information processing to the companies below to provide the service. Some of them process data outside Korea.</P>
        <Table
          head={['Recipient (country)', 'Task', 'Information transferred', 'Retention']}
          rows={[
            ['Supabase Inc. (servers in Seoul, Korea)', 'Database and sign-in', 'All items in section 1 except usage records', 'Until the contract ends or you delete your account'],
            ['Vercel Inc. (USA; server functions in Seoul, Korea)', 'Hosting the web service', 'Access logs, request contents', 'Until the contract ends'],
            ['OpenAI, L.L.C. (USA)', 'Generating and editing itineraries, summarizing preferences', 'Trip conversations, trip conditions, preferences', 'Up to 30 days after API processing under OpenAI’s policy (not used for training)'],
            ['Google LLC (USA)', 'Finding places in YouTube videos (Gemini), searching overseas places and routes (Google Maps)', 'Pasted YouTube video URLs, place names and destinations from conversations', 'Per Google’s policy after API processing'],
            ['PostHog Inc. (USA)', 'Usage analytics', 'Usage records, device and browser information', '1 year'],
            ['Kakao Corp. (Korea)', 'Sign-in, searching Korean places and routes', 'Kakao member ID, place names and destinations from conversations', 'Per Kakao’s policy'],
            ['Toss Payments Co., Ltd. (Korea)', 'Payment processing', 'Payment records', 'As required by law'],
          ]}
        />
        <P>
          International transfers happen over encrypted connections each time you use the service. If you do not want your data transferred abroad, you may stop using
          the service and delete your account, in which case itinerary generation will not be available. Usage analytics and payments apply from when those features
          launch.
        </P>
        <P>We do not sell or provide your personal information to third parties or use it for advertising, except when required by law.</P>
      </Section>

      <Section title="4. Use of YouTube API Services">
        <P>
          Plavel uses <strong className="text-fg">YouTube API Services</strong> to find places in travel videos. Through YouTube API Services we read the title, channel
          name, duration and public status of public travel videos. We do not access your YouTube or Google account data. We never download or store video files, audio
          or captions, and data obtained from the API is refreshed or deleted within 30 days.
        </P>
        <P>
          The Google Privacy Policy also applies to information processed through YouTube API Services:{' '}
          <A href="https://policies.google.com/privacy">https://policies.google.com/privacy</A>
        </P>
        <P>
          Plavel does not ask you to connect a Google account. If you have granted any service access to your Google account, you can revoke it at any time on the{' '}
          <A href="https://security.google.com/settings/security/permissions">Google security settings page</A>.
        </P>
      </Section>

      <Section title="5. Cookies and automatic collection">
        <P>
          We use cookies to keep you signed in. When usage analytics launches, we will also use cookies and browser storage for usage records; input field contents are
          masked in session replays and not stored. You can block cookies in your browser settings, but features that require sign-in will not work.
        </P>
      </Section>

      <Section title="6. Destruction">
        <P>
          Personal information is deleted without delay once its retention period ends or its purpose is fulfilled. Electronic files are deleted so they cannot be
          recovered, and information we must keep by law is stored separately and deleted when that period ends. Service data backups are deleted after 30 days.
        </P>
      </Section>

      <Section title="7. Your rights">
        <P>
          You may at any time request access to, correction, deletion or suspension of processing of your personal information, and withdraw consent (delete your
          account). Use the in-service menus (deleting trips, deleting or turning off preferences) or email the privacy officer below, and we will act without delay.
          You may also make requests through a legal representative or an authorized person.
        </P>
        <P>Children under 14 may not sign up.</P>
      </Section>

      <Section title="8. Security measures">
        <List
          items={[
            'All communication is encrypted (HTTPS), and database access rules let users read and write only their own data',
            'Only the operator can access API keys and admin permissions, and access is logged',
          ]}
        />
      </Section>

      <Section title="9. Privacy officer">
        <Table
          head={['Item', 'Details']}
          rows={[
            ['Privacy officer', OPERATOR.nameEn],
            ['Email', <A key="m" href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</A>],
          ]}
        />
        <P>Please send privacy questions, complaints or requests for remedies to the email above and we will reply promptly.</P>
      </Section>

      <Section title="10. Remedies">
        <P>For counseling or dispute resolution regarding privacy violations, you may contact the following Korean agencies.</P>
        <List
          items={[
            <>Personal Information Dispute Mediation Committee: +82-1833-6972 (<A href="https://www.kopico.go.kr">www.kopico.go.kr</A>)</>,
            <>Personal Information Infringement Report Center: 118 (<A href="https://privacy.kisa.or.kr">privacy.kisa.or.kr</A>)</>,
            'Supreme Prosecutors’ Office: 1301',
            'Korean National Police Agency: 182',
          ]}
        />
      </Section>

      <Section title="11. Changes">
        <P>We will announce changes to this policy in the service 7 days before they take effect (30 days for changes unfavorable to users).</P>
      </Section>
    </article>
  );
}
