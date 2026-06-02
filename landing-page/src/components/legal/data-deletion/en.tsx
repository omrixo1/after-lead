'use client'

import {
  LegalCallout,
  LegalList,
  LegalSection,
  LegalSummaryBox,
} from '@/components/landing/LegalPageLayout'
import { MailLink, legalVars as LEGAL } from '@/components/legal/shared'
import { LEGAL_LINKS } from '@/lib/legal'

const { appName, companyName, companyAddress, contactEmail, privacyEmail } = LEGAL

export function DataDeletionContentEn() {
  return (
    <>
      <p>
        This page describes how to delete personal and business data processed by {appName}. For full
        legal details, see our{' '}
        <a href={LEGAL_LINKS.privacySection10} className="text-brand hover:underline">
          Privacy Policy
        </a>
        .
      </p>

      <LegalCallout>
        Data deleted within 30 days upon request — confirmation by email with reference number.
      </LegalCallout>

      <LegalSection id="meta" title="Deleting Meta Ads data">
        <p>
          If you connected your Meta Ads account to {appName}, you can delete synchronized ad metrics
          in any of the following ways:
        </p>
        <LegalList
          items={[
            'Disconnect Meta in After Lead → Settings → Integrations',
            'Revoke access in Meta Business → Settings → Integrations → After Lead → Remove',
            `Send a request to ${privacyEmail} with your After Lead account email address`,
          ]}
        />
        <p>
          {companyName}{' '}implements the Meta GDPR callback at{' '}
          <code className="rounded bg-surface px-1.5 py-0.5 text-xs text-foreground">
            https://api.afterlead.io/meta/gdpr/deletion
          </code>
          . Requests initiated by Meta are processed within 72 hours; complete deletion occurs within
          30 days.
        </p>
      </LegalSection>

      <LegalSection id="shopify" title="Deleting Shopify data">
        <p>To delete your Shopify store data stored in {appName}:</p>
        <LegalList
          items={[
            'Shopify Admin → Apps → After Lead → Delete app',
            `Or request deletion at ${privacyEmail}`,
          ]}
        />
        <p>
          After revocation, active processing stops within 24 hours. Shopify data is deleted within 30
          days in accordance with Shopify GDPR webhooks (customers/redact, shop/redact).
        </p>
      </LegalSection>

      <LegalSection id="account" title="Deleting your After Lead account">
        <p>To request account closure and deletion of all your data:</p>
        <LegalList
          items={[
            `Email ${privacyEmail} from the address linked to your account`,
            'Use the subject line “Account deletion request”',
            'Include your organization / store name if applicable',
          ]}
        />
        <p>
          We will send a confirmation with a reference number. Complete purge is performed within 30
          days; backups are purged within 90 days.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="Contact">
        <p>
          <strong className="text-foreground">{companyName}</strong>
          <br />
          {companyAddress}
        </p>
        <LegalList
          items={[
            `Deletion / GDPR requests: ${privacyEmail}`,
            `General contact: ${contactEmail}`,
            'Response time: 72 hours for data-related requests',
          ]}
        />
      </LegalSection>
    </>
  )
}
