import type { Metadata } from 'next'

import { LegalList, LegalPageLayout, LegalSection } from '@/components/landing/LegalPageLayout'
import { JsonLd } from '@/components/landing/json-ld'
import { LEGAL } from '@/lib/legal'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = 'Politique de confidentialité'
const description = `Politique de confidentialité de ${LEGAL.appName} : collecte, utilisation et protection des données personnelles.`

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: '/privacy',
})

export default function PrivacyPage() {
  const {
    appName,
    companyName,
    companyAddress,
    contactEmail,
    privacyEmail,
    effectiveDate,
    lastUpdated,
    governingLaw,
  } = LEGAL

  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, '/privacy')} />
      <LegalPageLayout title="Politique de confidentialité" lastUpdated={lastUpdated}>
      <p>
        La présente politique de confidentialité décrit comment {companyName} («&nbsp;nous&nbsp;»,
        «&nbsp;notre&nbsp;») collecte, utilise, partage et protège les données personnelles via
        la plateforme {appName} (le «&nbsp;Service&nbsp;»). Date d&apos;entrée en vigueur&nbsp;:{' '}
        {effectiveDate}.
      </p>

      <LegalSection title="1. Responsable du traitement">
        <p>
          <strong className="text-foreground">{companyName}</strong>
          <br />
          {companyAddress}
          <br />
          E-mail&nbsp;:{' '}
          <a href={`mailto:${privacyEmail}`} className="text-brand hover:underline">
            {privacyEmail}
          </a>
        </p>
      </LegalSection>

      <LegalSection title="2. Données collectées">
        <p>Nous pouvons collecter les catégories de données suivantes&nbsp;:</p>
        <p className="font-medium text-foreground font-display">Informations utilisateur et compte</p>
        <LegalList
          items={[
            'Nom, prénom, adresse e-mail, numéro de téléphone',
            'Identifiants de connexion et informations d\'authentification',
            'Rôle, permissions et préférences au sein du Service',
          ]}
        />
        <p className="font-medium text-foreground font-display">Données boutique et commandes</p>
        <LegalList
          items={[
            'Informations boutique Shopify (nom, URL, paramètres)',
            'Commandes, statuts, produits, montants et historique COD',
            'Données clients finaux (nom, téléphone, adresse de livraison) transmises via vos intégrations',
          ]}
        />
        <p className="font-medium text-foreground font-display">Données publicitaires et analytics</p>
        <LegalList
          items={[
            'Identifiants de comptes Meta Ads et métriques de campagne (ROAS, FCR, dépenses)',
            'Données d\'utilisation du Service (pages consultées, actions, journaux techniques)',
            'Adresse IP, type de navigateur, appareil et horodatages de connexion',
          ]}
        />
      </LegalSection>

      <LegalSection title="3. Finalités du traitement">
        <p>Nous utilisons vos données pour&nbsp;:</p>
        <LegalList
          items={[
            'Fournir, maintenir et améliorer le Service ERP (confirmations COD, logistique, analytics)',
            'Traiter et synchroniser les commandes via Shopify et les campagnes via Meta',
            'Assurer le support client et la sécurité du Service',
            'Respecter nos obligations légales et réglementaires',
            'Analyser l\'usage agrégé afin d\'optimiser les fonctionnalités',
          ]}
        />
        <p>
          La base légale du traitement repose sur l&apos;exécution du contrat, nos intérêts
          légitimes (sécurité, amélioration du Service) et, le cas échéant, votre consentement
          (cookies non essentiels).
        </p>
      </LegalSection>

      <LegalSection title="4. Partage avec des tiers">
        <p>
          Nous ne vendons pas vos données personnelles. Nous pouvons les partager avec des
          sous-traitants strictement nécessaires au fonctionnement du Service&nbsp;:
        </p>
        <LegalList
          items={[
            'Shopify — synchronisation des commandes, produits et statuts boutique',
            'Meta (Facebook) — connexion des comptes publicitaires et récupération des métriques',
            'Prestataires de livraison et fulfillment — exécution des expéditions selon votre configuration',
            'Hébergeurs cloud et outils d\'infrastructure — stockage sécurisé et sauvegardes',
          ]}
        />
        <p>
          Ces tiers traitent les données conformément à leurs propres politiques de confidentialité
          et, lorsque applicable, dans le cadre d&apos;accords de sous-traitance (DPA).
        </p>
      </LegalSection>

      <LegalSection title="5. Transferts internationaux">
        <p>
          Vos données peuvent être traitées en dehors de votre pays de résidence (notamment au sein
          de l&apos;UE ou des États-Unis via nos prestataires). Nous mettons en place des garanties
          appropriées (clauses contractuelles types, mesures de sécurité) conformément au RGPD et
          aux exigences tunisiennes en matière de protection des données.
        </p>
      </LegalSection>

      <LegalSection title="6. Durée de conservation">
        <p>
          Nous conservons vos données aussi longtemps que votre compte est actif ou que nécessaire
          pour fournir le Service. À la clôture du compte, les données sont supprimées ou anonymisées
          dans un délai de 90 jours, sauf obligation légale de conservation plus longue (comptabilité,
          litiges). Les journaux techniques sont conservés jusqu&apos;à 12 mois.
        </p>
      </LegalSection>

      <LegalSection title="7. Vos droits">
        <p>
          Conformément au Règlement général sur la protection des données (RGPD) et à la loi
          tunisienne n° 2004-63 relative à la protection des données à caractère personnel, vous
          disposez des droits suivants&nbsp;:
        </p>
        <LegalList
          items={[
            'Droit d\'accès à vos données personnelles',
            'Droit de rectification des données inexactes',
            'Droit à l\'effacement (« droit à l\'oubli ») dans les cas prévus par la loi',
            'Droit à la limitation du traitement',
            'Droit à la portabilité des données',
            'Droit d\'opposition au traitement fondé sur l\'intérêt légitime',
            'Droit de retirer votre consentement à tout moment (sans affecter la licéité du traitement antérieur)',
          ]}
        />
        <p>
          Pour exercer vos droits, contactez&nbsp;:{' '}
          <a href={`mailto:${privacyEmail}`} className="text-brand hover:underline">
            {privacyEmail}
          </a>
          . Nous répondrons dans un délai de 30 jours. Vous pouvez également introduire une
          réclamation auprès de l&apos;Instance nationale de protection des données personnelles
          (INPDP) en Tunisie ou de l&apos;autorité compétente de votre pays de résidence.
        </p>
      </LegalSection>

      <LegalSection title="8. Cookies et technologies similaires">
        <p>Notre site et notre application peuvent utiliser&nbsp;:</p>
        <LegalList
          items={[
            'Cookies essentiels — authentification, sécurité, préférences de session',
            'Cookies analytiques — mesure d\'audience et performance (avec consentement lorsque requis)',
            'Stockage local — amélioration de l\'expérience utilisateur',
          ]}
        />
        <p>
          Vous pouvez gérer vos préférences via les paramètres de votre navigateur. Le refus de
          certains cookies peut limiter certaines fonctionnalités du Service.
        </p>
      </LegalSection>

      <LegalSection title="9. Sécurité">
        <p>
          Nous mettons en œuvre des mesures techniques et organisationnelles appropriées (chiffrement
          en transit, contrôle d&apos;accès, journalisation, sauvegardes) pour protéger vos données
          contre l&apos;accès non autorisé, la perte ou la divulgation.
        </p>
      </LegalSection>

      <LegalSection title="10. Mineurs">
        <p>
          Le Service s&apos;adresse aux professionnels. Nous ne collectons pas sciemment de données
          personnelles de personnes de moins de 18 ans.
        </p>
      </LegalSection>

      <LegalSection title="11. Modifications">
        <p>
          Nous pouvons mettre à jour cette politique. Les modifications substantielles seront
          communiquées par e-mail ou notification in-app. La date de «&nbsp;dernière mise à
          jour&nbsp;» en tête de page sera révisée en conséquence.
        </p>
      </LegalSection>

      <LegalSection title="12. Contact">
        <p>
          Questions ou demandes relatives à la vie privée&nbsp;:{' '}
          <a href={`mailto:${privacyEmail}`} className="text-brand hover:underline">
            {privacyEmail}
          </a>
          <br />
          {companyName} — {companyAddress}
          <br />
          Droit applicable&nbsp;: {governingLaw} et RGPD (le cas échéant).
        </p>
      </LegalSection>
    </LegalPageLayout>
    </>
  )
}
