'use client'

import {
  LegalList,
  LegalSection,
  LegalSubsection,
  MailLink,
} from '@/components/auth/legal-doc-ui'
import { LEGAL, LANDING_ROUTES } from '@/lib/legal-constants'

const {
  appName,
  companyName,
  companyAddress,
  companyContactLine,
  contactEmail,
  privacyEmail,
  legalEmail,
  effectiveDate,
  siteUrl,
} = LEGAL

export function LoginTermsContent() {
  return (
    <>
      <p>
        These Terms of Service (&quot;Terms&quot;) govern access to and use of the {appName}{' '}platform
        (the &quot;Service&quot;), available at{' '}
        <a href={siteUrl} className="text-[var(--brand-orange-light)] underline underline-offset-2 hover:text-white">
          {siteUrl.replace('https://', '')}
        </a>{' '}
        and the associated application. The Service is operated by {companyName}, {companyAddress} (
        {companyContactLine}). By creating an account or using the Service, you agree to these Terms.
        Effective date: {effectiveDate}.
      </p>

      <LegalSection id="section-1" title="1. Service Overview">
        <p>
          {appName}{' '}is a Software-as-a-Service (SaaS) Enterprise Resource Planning (ERP) platform
          designed for e-commerce merchants operating on a cash-on-delivery (COD) model in the MENA
          region (Maghreb, North Africa, and associated markets).
        </p>
        <p>The Service includes, in particular:</p>
        <LegalList
          items={[
            'Order management and commercial lifecycle tracking',
            'COD confirmation (agent calls, processing queue, confirmation rates)',
            'Logistics operations (preparation, shipping, delivery, returns)',
            'Analytics and dashboards (commercial performance, ROAS, operational KPIs)',
            'Shopify integration (order, product, and inventory synchronization)',
            'Meta Ads integration (aggregated advertising metrics, spend, campaign performance)',
          ]}
        />
        <p>
          {companyName}{' '}is an independent software vendor. The Service is not affiliated with, endorsed
          by, or sponsored by Shopify Inc. or Meta Platforms Inc. Any reference to Shopify or Meta
          refers to third-party services subject to their own terms.
        </p>
      </LegalSection>

      <LegalSection id="section-2" title="2. Service Access and Account Creation">
        <LegalSubsection title="a) Eligibility">
          <p>
            The Service is reserved for professionals, merchants, and organizations with the legal
            capacity to enter into contracts. You represent that you are acting in the course of your
            professional activity.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Accuracy of Information">
          <p>
            You agree to provide accurate, complete, and up-to-date information during registration and
            to keep it current. {companyName}{' '}may suspend an account in the event of manifestly false or
            incomplete information.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Organization Account (Tenant)">
          <p>
            A primary account corresponds to one organization (&quot;tenant&quot;). Only one organization
            account is permitted per business entity, unless otherwise agreed in writing by {companyName}.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Sub-Accounts">
          <p>
            The account owner may create sub-accounts for team members, with defined roles and
            permissions. The owner remains responsible for all actions performed under the organization
            account and its sub-accounts.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Authentication">
          <p>
            Access to the Service is available via email address and password, and/or via Google OAuth,
            depending on the options offered. You are solely responsible for the confidentiality of your
            credentials and for any activity carried out under your account.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-3" title="3. Subscription and Billing">
        <LegalSubsection title="a) Subscription Plans">
          <p>
            The Service is offered on a paid subscription basis (monthly or annual), according to the
            plans and pricing in effect published on {siteUrl} or communicated at the time of
            subscription.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Payment">
          <p>
            Amounts due are payable on the dates indicated on the invoice or in the billing interface.
            Failure to pay by the due date triggers a grace period of seven (7) calendar days, after
            which {companyName}{' '}may suspend access to the Service until payment is regularized.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) No Refunds">
          <p>
            Unless otherwise required by mandatory applicable law, no refund is granted for a
            subscription period that has started or been partially consumed.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Price Changes">
          <p>
            {companyName}{' '}may modify its pricing upon thirty (30) days&apos; notice by email or in-app
            notification. New pricing applies at the renewal following the effective date, unless
            terminated beforehand.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Termination by Customer">
          <p>
            You may terminate your subscription at any time via account settings or by email at{' '}
            <MailLink email={contactEmail} />. Termination takes effect at the end of the current
            billing period.
          </p>
        </LegalSubsection>
        <LegalSubsection title="f) Data Export">
          <p>
            After termination, an export of your business data remains available for thirty (30) days,
            upon request via <MailLink email={contactEmail} />{' '}or the Service&apos;s export features,
            followed by deletion in accordance with Section 11.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-4" title="4. Use of the Service and Obligations">
        <p>You agree to use the Service lawfully and in compliance with these Terms.</p>
        <LegalList
          items={[
            'Not to use the Service for illegal, fraudulent, misleading, or abusive purposes',
            'Not to attempt to reverse engineer, decompile, or extract the source code of the Service',
            'Not to access without authorization the accounts, data, or systems of other users',
            'Not to share your credentials, API keys, or integration tokens with unauthorized third parties',
            'To maintain the security of your access, devices, and connected integrations (Shopify, Meta, etc.)',
            'To process through the Service only data for which you have an appropriate legal basis',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-5" title="5. Shopify Integration">
        <p>
          This section governs {appName}&apos;s use of the Shopify API, in accordance with Shopify App
          Store requirements and applicable data protection obligations.
        </p>
        <LegalSubsection title="a) OAuth 2.0 Connection">
          <p>
            {appName}{' '}accesses the merchant&apos;s Shopify store via the OAuth 2.0 protocol, with the
            merchant&apos;s explicit authorization upon installation or connection of the application.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Requested Scopes (Permissions)">
          <p>
            {appName}{' '}requests only the permissions strictly necessary to provide the Service,
            including: <code className="text-foreground">read_orders</code>,{' '}
            <code className="text-foreground">read_products</code>,{' '}
            <code className="text-foreground">write_orders</code>,{' '}
            <code className="text-foreground">read_inventory</code> (non-exhaustive list, limited to
            the minimum required depending on enabled features).
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Shopify Data Accessed">
          <p>Data accessed includes, in particular:</p>
          <LegalList
            items={[
              'Orders (status, line items, amounts, operational history)',
              'Products and variants (reference, SKU, attributes necessary for operations)',
              'Customer data limited to name, phone number, and delivery address, strictly for COD order fulfillment',
            ]}
          />
          <p>
            {appName}{' '}does not access credit card data or payment information processed by Shopify
            Payments or any other payment provider.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Mandatory GDPR Webhooks (Shopify)">
          <p>{companyName}{' '}has implemented and maintains the following mandatory webhooks:</p>
          <LegalList
            items={[
              'customers/data_request — provision of the relevant customer data within a maximum of thirty (30) days',
              'customers/redact — deletion or anonymization of the relevant customer data within a maximum of thirty (30) days',
              'shop/redact — deletion of all merchant data associated with the store within a maximum of thirty (30) days',
            ]}
          />
        </LegalSubsection>
        <LegalSubsection title="e) Revocation and Cessation of Processing">
          <p>
            The merchant may revoke {appName}&apos;s access at any time from the Shopify admin (Installed
            Apps). Upon revocation, {companyName}{' '}ceases active processing of Shopify data within a
            maximum of twenty-four (24) hours, subject to legal retention obligations and deletion
            webhooks.
          </p>
        </LegalSubsection>
        <LegalSubsection title="f) Purpose of Use">
          <p>
            Shopify data is used exclusively to provide the Service to the merchant (order management,
            logistics, operational analytics). It is not sold, rented, or used for third-party advertising
            purposes.
          </p>
        </LegalSubsection>
        <LegalSubsection title="g) Merchant Responsibilities">
          <p>
            The merchant is responsible for having appropriate legal bases for processing their
            customers&apos; data, informing their customers in accordance with GDPR and local laws, and
            complying with Shopify&apos;s terms of use.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-6" title="6. Meta Ads Integration">
        <p>
          This section governs {appName}&apos;s use of Meta (Facebook) APIs, in compliance with the Meta
          Platform Policy and Meta App Review requirements.
        </p>
        <LegalSubsection title="a) Explicit Authorization">
          <p>
            {appName}{' '}accesses the Meta Ads API only after explicit user authorization via Meta OAuth.
            The user may revoke this authorization at any time from Meta settings or from {appName}{' '}
            (Settings → Integrations).
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Meta Data Accessed">
          <p>
            Data accessed is limited to aggregated advertising performance metrics, including: ad spend,
            impressions, clicks, purchases, and conversions by campaign, to the extent authorized by the
            granted permissions.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Meta Data Not Accessed">
          <p>{appName}{' '}does not access:</p>
          <LegalList
            items={[
              'Facebook profiles or personal data of Facebook end users',
              'Audience data, Custom Audiences, or Meta customer lists',
              'Creative ad content (images, videos, text) beyond what is strictly necessary for metrics',
              'Any data not expressly authorized by the user via OAuth permissions',
            ]}
          />
        </LegalSubsection>
        <LegalSubsection title="d) Purpose and Prohibition on Resale">
          <p>
            Meta data is used exclusively to display performance indicators to the merchant in {appName}.{' '}
            {companyName}{' '}does not sell, rent, share, or exploit Meta data for other commercial purposes,
            including resale to third parties, behavioral advertising, or database enrichment.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Meta Platform Policy Compliance">
          <p>{companyName}{' '}commits to complying with the Meta Platform Policy, including:</p>
          <LegalList
            items={[
              'Implementation and maintenance of the GDPR data deletion webhook (Data Deletion Callback)',
              'Verification of signed_request on data deletion callbacks issued by Meta',
              'Permission minimization: only necessary authorizations are requested',
              'Compliance with data usage limitations imposed by Meta',
            ]}
          />
        </LegalSubsection>
        <LegalSubsection title="f) Disconnection and Deletion">
          <p>
            Upon disconnection of the Meta integration, all Meta metrics and data stored by {appName}{' '}for
            that account are deleted within a maximum of thirty (30) days, subject to mandatory legal
            retention obligations.
          </p>
        </LegalSubsection>
        <LegalSubsection title="g) User Rights">
          <p>
            The user may at any time view, modify, or revoke granted permissions via Meta. For any
            request relating to data processed by {appName}{' '}in connection with Meta, contact{' '}
            <MailLink email={privacyEmail} />.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-7" title="7. Data and Privacy">
        <LegalSubsection title="a) Legal Bases">
          <p>
            Processing of personal data is primarily based on performance of the contract (provision of
            the Service) and, where applicable, on {companyName}&apos;s legitimate interest in securing
            and improving the Service.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Privacy Policy">
          <p>
            Detailed terms regarding collection, processing, retention, and data subject rights are
            described in the{' '}
            <a href={`https://afterlead.io${LANDING_ROUTES.privacy}`} className="text-[var(--brand-orange-light)] underline underline-offset-2 hover:text-white">
              Privacy Policy
            </a>{' '}
            available at {siteUrl}{LANDING_ROUTES.privacy}.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Hosting and Isolation">
          <p>
            Data is hosted within the European Union (Supabase / AWS infrastructure, Frankfurt region).
            Each tenant benefits from logical isolation: an account may access only its organization&apos;s
            data.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) No Sale of Data">
          <p>
            {companyName}{' '}does not sell or rent the personal or business data of its users to third
            parties, including data originating from Shopify or Meta.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Portability and Retention">
          <p>
            A data export is available upon request. Upon account termination, data is deleted within a
            maximum of thirty (30) days after the export period, unless otherwise required by law.
          </p>
        </LegalSubsection>
        <LegalSubsection title="f) GDPR Rights">
          <p>
            In accordance with GDPR, you have the rights of access, rectification, erasure, restriction,
            objection, and portability. To exercise your rights: <MailLink email={privacyEmail} />.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-8" title="8. Intellectual Property">
        <LegalList
          items={[
            `${companyName} holds all intellectual property rights relating to the platform, source code, interface, documentation, and the "${appName}" brand`,
            'You retain ownership of your business data and business content',
            `You grant ${companyName} a limited, non-exclusive, and revocable license to use your data solely for the purpose of providing, maintaining, and improving the Service`,
            'No license is granted to you over the source code or internal components of the platform',
            `The "${appName}" brand and associated distinctive signs may not be used without prior written consent from ${companyName}`,
          ]}
        />
      </LegalSection>

      <LegalSection id="section-9" title="9. Availability and Service Level">
        <LegalList
          items={[
            'Monthly availability target: 99.5%, excluding planned maintenance',
            'Scheduled maintenance is, where possible, announced at least twenty-four (24) hours in advance',
            `${companyName} is not responsible for interruptions attributable to third parties (Shopify, Meta, Cloudflare, network operators, etc.)`,
            'No SLA compensation is included in standard plans; an enterprise SLA may be offered upon written request',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-10" title="10. Limitation of Liability">
        <p>
          The Service is provided &quot;as is&quot; and &quot;as available.&quot; To the extent permitted
          by applicable law, {companyName}{' '}disclaims all implied warranties, including merchantability
          and fitness for a particular purpose.
        </p>
        <LegalList
          items={[
            `${companyName} shall not be liable for indirect damages, loss of revenue, loss of profits, loss of data, or business decisions made based on displayed analytics`,
            'The total cumulative liability of ' +
              companyName +
              ' under the Service is capped at the amount actually paid by you during the twelve (12) months preceding the triggering event',
            'You are responsible for the accuracy of data entered, imported, or synchronized in the Service',
            'You remain solely responsible for compliance with your legal obligations (taxation, consumer protection, e-commerce, telemarketing, etc.)',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-11" title="11. Suspension and Termination">
        <LegalSubsection title={`a) Suspension by ${companyName}`}>
          <p>
            {companyName}{' '}may suspend or limit access to the Service in the event of a violation of these
            Terms, non-payment after expiration of the grace period, a proven risk to Service security,
            or upon request of a competent authority.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Immediate Suspension">
          <p>
            Immediate suspension, without notice, may occur in the event of fraudulent use, illegal
            activity, attempted intrusion, or compromise of third-party integrations.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Termination by User">
          <p>
            You may terminate your account at any time via Service Settings or by email at{' '}
            <MailLink email={contactEmail} />.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Consequences of Termination">
          <p>
            Upon termination, a thirty (30) day export window is opened. After this period, all tenant
            data is permanently deleted, subject to mandatory legal obligations.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Survival of Provisions">
          <p>
            Provisions relating to intellectual property, limitation of liability, governing law,
            confidentiality, and any obligation arising before termination survive the end of the
            contract.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-12" title="12. Changes to These Terms">
        <LegalList
          items={[
            'Material changes are subject to thirty (30) days&apos; notice by email or in-app notification',
            'Minor changes (clarifications, regulatory compliance updates, formatting) may be notified only within the application',
            'Continued use of the Service after the effective date constitutes acceptance of the modified Terms',
            'If you disagree, you may terminate your account before the effective date of the changes',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-13" title="13. Governing Law and Dispute Resolution">
        <p>
          These Terms are governed by Tunisian law. Any dispute relating to the Service falls under the
          exclusive jurisdiction of the courts of Tunis, subject to mandatory consumer protection
          provisions applicable in the user&apos;s country of residence, where applicable.
        </p>
      </LegalSection>

      <LegalSection id="section-14" title="14. Contact and Complaints">
        <LegalList
          items={[
            `General inquiries: ${contactEmail}`,
            `Personal data / GDPR: ${privacyEmail}`,
            `Legal questions: ${legalEmail}`,
            'Target response time: five (5) business days for general inquiries; seventy-two (72) hours for personal data requests',
          ]}
        />
        <p>
          {companyName}{' '}— {companyAddress}
          <br />
          {companyContactLine}
        </p>
      </LegalSection>
    </>
  )
}
