'use client'

import {
  LegalCallout,
  LegalList,
  LegalSection,
  LegalSubsection,
  LegalTable,
  LegalTableOfContents,
} from '@/components/landing/LegalPageLayout'
import { MailLink, legalVars as LEGAL } from '@/components/legal/shared'
import { LEGAL_LINKS } from '@/lib/legal'

const {
  appName,
  companyName,
  companyAddress,
  contactEmail,
  privacyEmail,
  effectiveDate,
  siteUrl,
} = LEGAL

const TOC = [
  { id: 'section-1', label: 'Who we are' },
  { id: 'section-2', label: 'Data collected and sources' },
  { id: 'section-3', label: 'Purposes and legal bases for processing' },
  { id: 'section-4', label: 'Shopify integration — processing details' },
  { id: 'section-5', label: 'Meta Ads integration — processing details' },
  { id: 'section-6', label: 'Data sharing' },
  { id: 'section-7', label: 'Data security' },
  { id: 'section-8', label: 'Data retention' },
  { id: 'section-9', label: 'Your rights (GDPR and Tunisian law)' },
  { id: 'section-10', label: 'Meta data deletion' },
  { id: 'section-11', label: 'Cookies and local storage' },
  { id: 'section-12', label: 'Minors' },
  { id: 'section-13', label: 'Policy changes' },
  { id: 'section-14', label: 'Contact' },
]

export function PrivacyContentEn() {
  return (
    <>
      <LegalCallout>{companyName}{' '}never sells your data.</LegalCallout>

      <LegalTableOfContents title="Table of contents" items={TOC} />

      <p>
        This Privacy Policy (&quot;Policy&quot;) describes how {companyName}{' '}(&quot;we&quot;,
        &quot;our&quot;) collects, uses, shares, retains, and protects personal data and business
        data processed through the {appName}{' '}platform (the &quot;Service&quot;), accessible at{' '}
        <a href={siteUrl} className="text-brand hover:underline">
          afterlead.io
        </a>
        . Effective date: {effectiveDate}.
      </p>

      <LegalSection id="section-1" title="1. Who we are">
        <p>
          {companyName}{' '}is the publisher of a SaaS ERP software designed for e-commerce merchants
          operating on cash-on-delivery (COD), primarily in the MENA region.
        </p>
        <p>
          {companyName}{' '}acts as the{' '}
          <strong className="text-foreground">data controller</strong> within the meaning of
          Regulation (EU) 2016/679 (GDPR) for personal data it determines and processes through the
          Service.
        </p>
        <p>
          <strong className="text-foreground">Address:</strong> {companyAddress}
          <br />
          <strong className="text-foreground">Privacy / DPO contact:</strong>{' '}
          <MailLink email={privacyEmail} />
        </p>
        <p>
          {companyName}{' '}is an independent software publisher. We are not affiliated with, endorsed
          by, or official partners of Shopify Inc. or Meta Platforms Inc.
        </p>
      </LegalSection>

      <LegalSection id="section-2" title="2. Data collected and sources">
        <LegalSubsection title="2.1 Account data (provided at registration)">
          <LegalList
            items={[
              'Full name and email address',
              'Password — stored hashed with bcrypt (cost factor 12), never in plain text',
              'Google OAuth sign-in: Google identifier, display name, and email address',
              'Phone number (optional)',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.2 Store and order data (via integrations)">
          <LegalList
            items={[
              'Via Shopify: orders (number, amount, status, line items), product information, customer delivery data (name, phone, address) transmitted by your store',
              'Via manual COD entry: orders created directly in After Lead by your team',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.3 COD confirmation data">
          <LegalList
            items={[
              'Call history (timestamp, status, assigned agent)',
              'Confirmation or cancellation reasons',
              'Agent notes and comments',
              'Customer phone numbers (provided by the merchant as part of COD operations)',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.4 Meta Ads data">
          <p>Only if you connect your Meta Ads account:</p>
          <LegalList
            items={[
              'Aggregated campaign metrics: spend, impressions, clicks, purchases, CPM, CPC, CTR',
              'Advertising campaign identifiers and names',
              'Ad account currency',
            ]}
          />
          <p>{appName}{' '}does not access:</p>
          <LegalList
            items={[
              "End users' Facebook profiles",
              'Custom Audiences',
              'Ad creatives (images, videos, copy)',
              'Personal data of individuals who viewed your ads',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.5 Inventory and logistics data">
          <LegalList
            items={[
              'Products, SKUs, and stock levels',
              'Stock movements (inbound, outbound, returns)',
              'Warehouses and fulfillment configurations',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.6 Technical data collected automatically">
          <LegalList
            items={[
              'IP address (security and approximate geolocation)',
              'User-agent and browser type',
              'Session identifiers (JWT — revocable in the database)',
              'Activity and audit logs (user actions)',
              'Login timestamps',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.7 Financial and HR data">
          <LegalList
            items={[
              'Financial summaries (revenue, margins, costs) entered or calculated in the Service',
              'Team compensation (amounts in TND entered by the merchant)',
              'Declared business expenses',
            ]}
          />
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-3" title="3. Purposes and legal bases for processing">
        <LegalTable
          headers={['Purpose', 'Legal basis']}
          rows={[
            ['Provision of the ERP Service', 'Performance of contract'],
            ['Shopify order synchronization', 'Performance of contract'],
            ['Display of Meta Ads metrics', 'Performance of contract'],
            ['COD confirmation and logistics', 'Performance of contract'],
            ['Security and fraud prevention', 'Legitimate interest'],
            ['Service improvement (aggregated and anonymized analytics)', 'Legitimate interest'],
            ['Service communications (maintenance, incidents, billing)', 'Legitimate interest'],
            ['Compliance with legal obligations', 'Legal obligation'],
            ['Direct marketing (newsletters, offers)', 'Consent — where applicable'],
          ]}
        />
      </LegalSection>

      <LegalSection id="section-4" title="4. Shopify integration — processing details">
        <p>
          This section details the processing of Shopify data, in accordance with Shopify App Store
          requirements.
        </p>
        <LegalList
          items={[
            `${appName} accesses your store via Shopify OAuth 2.0, with your explicit authorization`,
            'Requested scopes (minimum necessary): read_orders, write_orders (order management), read_products (catalog), read_inventory (stock), read_customers (delivery information only)',
            `${appName} never stores credit card data or payment information`,
            'Shopify customer data (name, phone, address) is used exclusively for COD delivery and related operations',
          ]}
        />
        <p className="font-medium text-foreground">Shopify GDPR webhooks implemented and active:</p>
        <LegalList
          items={[
            'customers/data_request — response within thirty (30) days',
            'customers/redact — deletion or anonymization within thirty (30) days',
            'shop/redact — complete deletion of store data within thirty (30) days',
          ]}
        />
        <LegalList
          items={[
            'Revocation: Shopify Admin → Apps → After Lead → Delete',
            'After revocation: active processing stops within twenty-four (24) hours',
            'Deletion of stored Shopify data within thirty (30) days',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-5" title="5. Meta Ads integration — processing details">
        <p>
          This section details the processing of Meta data, in accordance with Meta App Review
          requirements and the Meta Platform Policy.
        </p>
        <LegalList
          items={[
            `${appName} accesses the Meta Marketing API with your explicit authorization via Meta OAuth`,
            'Requested permissions: ads_read (read campaign metrics); ads_management only if you explicitly enable this feature',
            'Data read: aggregated campaign metrics (spend, impressions, clicks, purchases) — no personal data of Facebook users',
            'Exclusive use: displaying your advertising performance in your After Lead dashboard',
          ]}
        />
        <p>{companyName}{' '}commits to:</p>
        <LegalList
          items={[
            'Never selling Meta data to third parties',
            'Never using Meta data for purposes other than providing the Service',
            'Complying with the Meta Platform Policy',
            'Maintaining an active GDPR deletion webhook, with signed_request (HMAC) verification on every callback',
          ]}
        />
        <LegalList
          items={[
            'Revocation: Meta Business Settings → Integrations → After Lead → Remove access; or Settings → Integrations in After Lead',
            'After revocation: deletion of synchronized Meta metrics within thirty (30) days',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-6" title="6. Data sharing">
        <LegalCallout>{companyName}{' '}never sells your data.</LegalCallout>
        <p>Sharing is limited to subprocessors strictly necessary for the operation of the Service:</p>
        <LegalTable
          headers={['Subprocessor', 'Role', 'Location', 'Policy']}
          rows={[
            ['Supabase (PostgreSQL)', 'Database', 'EU (Frankfurt)', 'supabase.com/privacy'],
            ['AWS S3', 'File storage', 'EU', 'aws.amazon.com/privacy'],
            ['Cloudflare', 'CDN, security, DNS', 'Global', 'cloudflare.com/privacy'],
            ['Shopify', 'Store synchronization', 'Canada / Global', 'shopify.com/legal/privacy'],
            ['Meta Platforms', 'Advertising API', 'United States', 'facebook.com/privacy'],
          ]}
        />
        <p>
          Transfers to third countries are governed by standard contractual clauses (SCCs) compliant
          with the GDPR, or by transfer mechanisms recognized by the European Commission.
        </p>
      </LegalSection>

      <LegalSection id="section-7" title="7. Data security">
        <LegalCallout>
          Technical tenant isolation guaranteed — each organization accesses only its own data.
        </LegalCallout>
        <LegalList
          items={[
            'Encryption in transit: TLS 1.2+ on all connections',
            'Passwords: hashed with bcrypt (cost factor 12)',
            'Authentication: JWT with sessions revocable in the database',
            'Data isolation: each tenant (organization) accesses only its own data — enforced on every request',
            'API keys and integration tokens: stored encrypted, never exposed in plain text',
            'Hosting: dedicated Contabo EU infrastructure (Germany)',
            'Backups: automatic via Supabase, encrypted',
            'Audit logs: all sensitive actions are recorded',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-8" title="8. Data retention">
        <LegalCallout>
          Data deleted within 30 days upon request or after account closure.
        </LegalCallout>
        <LegalTable
          headers={['Data type', 'Retention period']}
          rows={[
            ['Account data', 'Duration of active account'],
            ['Orders and COD history', 'Duration of active account'],
            ['Authentication sessions', '30 days'],
            ['Audit logs', '12 months'],
            ['Meta Ads metrics', 'Duration of active account (or until Meta disconnection)'],
            ['Data after account closure', 'Deletion within 30 days'],
            ['Backups', 'Purge within 90 days'],
          ]}
        />
        <p>
          Upon a deletion request, a complete purge is performed within thirty (30) days. An email
          confirmation with a reference number is sent to you when processing is complete.
        </p>
      </LegalSection>

      <LegalSection id="section-9" title="9. Your rights (GDPR and Tunisian law)">
        <p>
          In accordance with the GDPR and Tunisian Law No. 2004-63 on the protection of personal
          data, you have the following rights:
        </p>
        <LegalList
          items={[
            'Right of access: obtain a copy of your data',
            'Right to rectification: correct inaccurate or incomplete data',
            'Right to erasure: request deletion of your data',
            'Right to restriction: limit certain processing activities',
            'Right to portability: receive your data in a structured format (JSON / CSV)',
            'Right to object: object to processing based on legitimate interest',
            'Right to withdraw consent: at any time, without affecting the lawfulness of prior processing',
          ]}
        />
        <p>
          To exercise your rights: <MailLink email={privacyEmail} />
          <br />
          Maximum response time: thirty (30) days.
        </p>
        <p className="font-medium text-foreground">Complaint to a supervisory authority:</p>
        <LegalList
          items={[
            'France / EU: CNIL — cnil.fr',
            'Tunisia: INPDP — inpdp.nat.tn',
            'Other countries: local competent data protection authority',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-10" title="10. Meta data deletion specifically">
        <p>
          {companyName}{' '}implements Meta&apos;s GDPR data deletion callback in accordance with Meta
          Platform Policy requirements:
        </p>
        <LegalList
          items={[
            'Callback URL: https://api.afterlead.io/meta/gdpr/deletion',
            'Verification: HMAC signed_request signature validated on every request',
            'Timeline: processing within seventy-two (72) hours, complete deletion within thirty (30) days',
            'Confirmation: reference code provided to Meta and, upon request, to the user',
          ]}
        />
        <p className="font-medium text-foreground">To manually delete your Meta data:</p>
        <LegalList
          items={[
            'Disconnect Meta in After Lead → Settings → Integrations',
            'Send a request to privacy@afterlead.io',
            'Use the afterlead.io/data-deletion page (deletion instructions — see link below)',
          ]}
        />
        <p>
          Dedicated page:{' '}
          <a href={LEGAL_LINKS.dataDeletion} className="text-brand hover:underline">
            afterlead.io{LEGAL_LINKS.dataDeletion}
          </a>
        </p>
      </LegalSection>

      <LegalSection id="section-11" title="11. Cookies and local storage">
        <LegalList
          items={[
            'Session cookies: authentication only (httpOnly attribute)',
            'Browser localStorage: interface preferences and session cache (no sensitive personal data)',
            'No third-party advertising or tracking cookies',
            'No Facebook / Meta pixel on our marketing or application pages',
          ]}
        />
        <p>
          Disabling essential cookies prevents signing in to the Service. The marketing site
          (afterlead.io) uses local storage limited to theme and language preferences.
        </p>
      </LegalSection>

      <LegalSection id="section-12" title="12. Minors">
        <p>
          The Service is intended exclusively for adult professionals (minimum age 18).{' '}
          {companyName}{' '}does not knowingly collect personal data from minors. If you believe a minor
          has submitted data to us, contact <MailLink email={privacyEmail} />.
        </p>
      </LegalSection>

      <LegalSection id="section-13" title="13. Policy changes">
        <LegalList
          items={[
            'Material changes: email notification thirty (30) days before the effective date',
            'Minor changes (clarifications, compliance): update of the date at the top of this page',
            'Previous versions available upon request at privacy@afterlead.io',
          ]}
        />
        <p>
          We encourage you to review this page regularly. Continued use of the Service after the
          effective date constitutes acceptance of the revised Policy, unless you object within the
          applicable timeframe.
        </p>
      </LegalSection>

      <LegalSection id="section-14" title="14. Contact">
        <p>
          <strong className="text-foreground">Data controller</strong>
          <br />
          {companyName}
          <br />
          {companyAddress}
        </p>
        <LegalList
          items={[
            `Privacy / GDPR: ${privacyEmail}`,
            `General contact: ${contactEmail}`,
            'Response time: seventy-two (72) hours for data-related requests; five (5) business days for other requests',
          ]}
        />
        <p>
          Related documents:{' '}
          <a href={LEGAL_LINKS.terms} className="text-brand hover:underline">
            Terms of Service
          </a>
        </p>
      </LegalSection>
    </>
  )
}
