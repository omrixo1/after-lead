import {
  LegalCallout,
  LegalList,
  LegalSection,
  LegalSummaryBox,
} from '@/components/landing/LegalPageLayout'
import { LEGAL } from '@/lib/legal'

const { appName, companyName, companyAddress, contactEmail, privacyEmail } = LEGAL

function MailLink({ email }: { email: string }) {
  return (
    <a href={`mailto:${email}`} className="text-brand hover:underline">
      {email}
    </a>
  )
}

export function DataDeletionContent() {
  return (
    <>
      <LegalSummaryBox title="Summary in English">
        <p>
          This page explains how to request deletion of your data from {companyName}, including Meta
          Ads metrics and Shopify store data synced through our ERP platform.
        </p>
        <p>
          You can disconnect integrations in After Lead settings, revoke access in Meta Business or
          Shopify Admin, or email <MailLink email={privacyEmail} />. We process Meta GDPR deletion
          callbacks automatically and complete erasure within 30 days.
        </p>
      </LegalSummaryBox>

      <p>
        Cette page décrit les procédures de suppression des données personnelles et métier
        traitées par {appName}. Pour le détail juridique complet, consultez notre{' '}
        <a href="/privacy#section-10" className="text-brand hover:underline">
          Politique de confidentialité
        </a>
        .
      </p>

      <LegalCallout>
        Données supprimées sous 30 jours sur demande — confirmation par e-mail avec numéro de
        référence.
      </LegalCallout>

      <LegalSection id="meta" title="Suppression des données Meta Ads">
        <p>
          Si vous avez connecté votre compte Meta Ads à {appName}, vous pouvez supprimer les
          métriques publicitaires synchronisées de l&apos;une des façons suivantes&nbsp;:
        </p>
        <LegalList
          items={[
            'Déconnecter Meta dans After Lead → Paramètres → Intégrations',
            'Révoquer l’accès dans Meta Business → Paramètres → Intégrations → After Lead → Supprimer',
            'Envoyer une demande à privacy@afterlead.io avec l’adresse e-mail de votre compte After Lead',
          ]}
        />
        <p>
          {companyName} implémente le callback RGPD Meta à l&apos;adresse{' '}
          <code className="rounded bg-surface px-1.5 py-0.5 text-xs text-foreground">
            https://api.afterlead.io/meta/gdpr/deletion
          </code>
          . Les demandes initiées par Meta sont traitées sous 72&nbsp;heures ; la suppression
          complète intervient sous 30&nbsp;jours.
        </p>
      </LegalSection>

      <LegalSection id="shopify" title="Suppression des données Shopify">
        <p>
          Pour supprimer les données de votre boutique Shopify stockées dans {appName}&nbsp;:
        </p>
        <LegalList
          items={[
            'Admin Shopify → Applications → After Lead → Supprimer l’application',
            'Ou demander la suppression à privacy@afterlead.io',
          ]}
        />
        <p>
          Après révocation, le traitement actif s&apos;arrête sous 24&nbsp;heures. Les données
          Shopify sont supprimées sous 30&nbsp;jours conformément aux webhooks RGPD Shopify
          (customers/redact, shop/redact).
        </p>
      </LegalSection>

      <LegalSection id="account" title="Suppression du compte After Lead">
        <p>
          Pour demander la fermeture de votre compte et la suppression de l&apos;ensemble de vos
          données&nbsp;:
        </p>
        <LegalList
          items={[
            `Envoyer un e-mail à ${privacyEmail} depuis l’adresse associée à votre compte`,
            'Préciser « Demande de suppression de compte » dans l’objet du message',
            'Indiquer le nom de votre organisation / boutique si applicable',
          ]}
        />
        <p>
          Nous vous enverrons une confirmation avec un numéro de référence. La purge complète est
          effectuée sous 30&nbsp;jours ; les sauvegardes sont purgées sous 90&nbsp;jours.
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
            `Demandes de suppression / RGPD : ${privacyEmail}`,
            `Contact général : ${contactEmail}`,
            'Délai de réponse : 72 heures pour les demandes relatives aux données',
          ]}
        />
      </LegalSection>
    </>
  )
}
