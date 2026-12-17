import type { Metadata } from 'next';
import Link from 'next/link';
import { A, DocTitle, List, P, Section } from '../../doc';
import { OPERATOR } from '../../operator';

export const metadata: Metadata = { title: 'Terms of Service' };

/**
 * 이용약관 영문판(유튜브 API 심사 검토자용). 내용은 한국어판(/terms)과 같게 유지하고, 다르면 한국어판이 우선합니다.
 * 한국어판을 고치면 이 파일도 같이 고칩니다.
 */
export default function TermsEnPage() {
  return (
    <article lang="en">
      <DocTitle title="Terms of Service" effective="December 17, 2026" effectiveLabel="Effective" other={{ href: '/terms', label: '한국어' }} />
      <div className="mt-6">
        <P>This is an English translation for convenience. If it differs from the Korean version, the Korean version prevails.</P>
      </div>

      <Section title="Article 1 (Purpose)">
        <P>
          These Terms set out the conditions and procedures for using Plavel (the &ldquo;Service&rdquo;) provided by {OPERATOR.nameEn} (the
          &ldquo;Operator&rdquo;), and the rights and obligations of the Operator and users.
        </P>
      </Section>

      <Section title="Article 2 (The Service)">
        <P>
          The Service is a web service in which AI creates a day-by-day itinerary, map route, budget estimate and links to booking site searches based on the trip
          conditions a user describes in a chat.
        </P>
        <List
          items={[
            'Places are chosen from places verified on Kakao Maps or Google Maps and places that appear in public YouTube travel videos.',
            'Opening hours, prices, travel times, weather and exchange rates are external information and estimates, and may differ from reality. Please check them yourself before visiting or booking.',
            'Flights, accommodation, transport and tours are booked on linked external sites, and those transactions are between you and that site.',
          ]}
        />
      </Section>

      <Section title="Article 3 (Sign-up and accounts)">
        <List
          items={[
            'You sign up by signing in with a Kakao account. Children under 14 may not sign up.',
            'Your account is for your own use only and may not be lent or sold to others.',
            <>
              You may delete your account at any time. Your personal information will then be deleted as described in the{' '}
              <Link href="/en/privacy" className="text-link underline">
                Privacy Policy
              </Link>
              .
            </>,
          ]}
        />
      </Section>

      <Section title="Article 4 (Free trips and paid products)">
        <List
          items={[
            'Each Kakao account receives one free trip per month. It renews on the 1st of each month and does not carry over.',
            'Paid products are sold per trip, and each product offers a different amount of editing for that trip (the edit gauge). Prices and contents are shown on the payment screen.',
            'The edit gauge decreases by the amount actually used when the itinerary is edited. When the gauge runs out, you can upgrade to a higher product by paying the difference.',
            'Paid products apply from when the payment feature launches.',
          ]}
        />
      </Section>

      <Section title="Article 5 (Withdrawal and refunds)">
        <List
          items={[
            'Paid products are digital content used for itinerary generation immediately upon payment, so under Article 17(2) of the Act on the Consumer Protection in Electronic Commerce, withdrawal may be restricted once provision has started. We notify you of this on the payment screen before payment.',
            'However, if you request a refund within 7 days of payment and have not used that trip’s edit gauge, we refund the full amount. This refund is limited to once per month per Kakao account.',
            'If you could not use a product properly due to a fault of the Service, we refund it regardless of the conditions above.',
            'Refunds are returned to the original payment method and may take a few days depending on the card issuer.',
          ]}
        />
      </Section>

      <Section title="Article 6 (User obligations)">
        <P>Users must not:</P>
        <List
          items={[
            'call the Service in bulk or scrape its results with automated tools;',
            'interfere with the Service or other users’ normal use;',
            'enter content that infringes others’ personal information or rights;',
            'violate laws or these Terms.',
          ]}
        />
        <P>If you do, the Operator may restrict your use or suspend your account after notice. In urgent cases we may restrict first and notify you immediately.</P>
      </Section>

      <Section title="Article 7 (Content and rights)">
        <List
          items={[
            'The conversations you enter and the itineraries you create belong to you. The Operator uses them only to provide and improve the Service.',
            'Rights to the Service’s screens, design and software belong to the Operator.',
            'If you make an itinerary public with a share link, anyone with the link can view it. Preference information is not shown on shared pages.',
          ]}
        />
      </Section>

      <Section title="Article 8 (YouTube and external services)">
        <P>
          The Service uses <strong className="text-fg">YouTube API Services</strong> to find public travel videos and links recommended places to the original videos.{' '}
          <strong className="text-fg">By using the Service, you agree to be bound by the YouTube Terms of Service</strong>:{' '}
          <A href="https://www.youtube.com/t/terms">https://www.youtube.com/t/terms</A>
        </P>
        <P>
          The Google Privacy Policy (<A href="https://policies.google.com/privacy">https://policies.google.com/privacy</A>) applies to information processed through
          YouTube API Services. Rights to the videos and their contents belong to their creators and YouTube.
        </P>
        <P>
          Maps and place information come from Kakao and Google Maps, exchange rates from ExchangeRate-API, and weather from the Korea Meteorological Administration and
          OpenWeather, each subject to its own terms.
        </P>
      </Section>

      <Section title="Article 9 (Changes and suspension)">
        <P>
          The Operator may change the Service or temporarily suspend it for maintenance, failures, or outages of external services. When this can be foreseen, we
          announce it in the Service in advance. If a paid product becomes unusable, we refund the remaining product.
        </P>
      </Section>

      <Section title="Article 10 (Limitation of liability)">
        <List
          items={[
            'AI-generated itineraries and external information are for reference. The Operator is not liable for damages caused by inaccurate information unless due to intent or gross negligence.',
            'Damages arising from transactions on external booking sites or local circumstances (closures, price changes, transport delays, etc.) are a matter between the relevant business and the user.',
            'This Article does not apply where the Operator cannot be exempted from liability under applicable law.',
          ]}
        />
      </Section>

      <Section title="Article 11 (Changes to these Terms)">
        <P>
          We will announce changes to these Terms in the Service 7 days before they take effect (30 days for changes unfavorable to users). If you do not agree to the
          changes, you may delete your account.
        </P>
      </Section>

      <Section title="Article 12 (Disputes)">
        <P>
          These Terms are governed by the laws of the Republic of Korea. We will first try to resolve disputes through discussion; if litigation is needed, it will be
          handled by the competent court under the Civil Procedure Act of Korea. Contact: <A href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</A>
        </P>
      </Section>

      <Section title="Addendum">
        <P>These Terms take effect on December 17, 2026.</P>
      </Section>
    </article>
  );
}
