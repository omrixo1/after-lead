import type { Metadata } from 'next'

import { LegalList, LegalPageLayout, LegalSection } from '@/components/landing/LegalPageLayout'
import { JsonLd } from '@/components/landing/json-ld'
import { LEGAL } from '@/lib/legal'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = "Conditions générales d'utilisation"
const description = `Conditions générales d'utilisation de la plateforme ${LEGAL.appName}, ERP e-commerce COD pour le MENA.`

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: '/terms',
})

export default function TermsPage() {
  const { appName, companyName, companyAddress, contactEmail, effectiveDate, lastUpdated, governingLaw } =
    LEGAL

  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, '/terms')} />
      <LegalPageLayout title="Conditions générales d'utilisation" lastUpdated={lastUpdated}>
      <p>
        Les présentes conditions générales d&apos;utilisation («&nbsp;CGU&nbsp;») régissent l&apos;accès
        et l&apos;utilisation de la plateforme {appName} (le «&nbsp;Service&nbsp;»), opérée par{' '}
        {companyName}, {companyAddress}. En créant un compte ou en utilisant le Service, vous acceptez
        ces CGU. Date d&apos;entrée en vigueur&nbsp;: {effectiveDate}.
      </p>

      <LegalSection title="1. Description du Service">
        <p>
          {appName} est une plateforme ERP (Enterprise Resource Planning) destinée aux marchands
          e-commerce en paiement à la livraison (COD). Le Service permet notamment&nbsp;:
        </p>
        <LegalList
          items={[
            'La gestion et la confirmation des commandes COD',
            'Le suivi des opérations logistiques (préparation, expédition, livraison)',
            'L\'intégration avec Shopify et Meta (publicités, analytics)',
            'Le pilotage financier et opérationnel de l\'activité e-commerce',
          ]}
        />
      </LegalSection>

      <LegalSection title="2. Compte et éligibilité">
        <p>
          Vous devez fournir des informations exactes lors de l&apos;inscription et maintenir la
          confidentialité de vos identifiants. Vous êtes responsable de toute activité effectuée
          sous votre compte. Le Service est réservé aux professionnels et commerçants disposant
          de la capacité juridique pour contracter.
        </p>
      </LegalSection>

      <LegalSection title="3. Responsabilités de l'utilisateur">
        <p>En utilisant {appName}, vous vous engagez à&nbsp;:</p>
        <LegalList
          items={[
            'Utiliser le Service conformément aux lois applicables et à ces CGU',
            'Ne traiter via le Service que des données pour lesquelles vous disposez d\'une base légale',
            'Maintenir la sécurité de votre compte et de vos intégrations (Shopify, Meta, etc.)',
            'Informer promptement ' + companyName + ' de toute utilisation non autorisée de votre compte',
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Utilisations interdites">
        <p>Il est strictement interdit de&nbsp;:</p>
        <LegalList
          items={[
            'Utiliser le Service à des fins illégales, frauduleuses ou trompeuses',
            'Tenter d\'accéder sans autorisation aux systèmes, données ou comptes d\'autres utilisateurs',
            'Contourner les mesures de sécurité ou les limites techniques du Service',
            'Revendre, sous-licencier ou exploiter commercialement le Service sans accord écrit',
            'Transmettre des virus, scripts malveillants ou tout contenu nuisible',
            'Utiliser le Service pour collecter des données personnelles en violation du RGPD ou des lois locales',
          ]}
        />
      </LegalSection>

      <LegalSection title="5. Propriété intellectuelle">
        <p>
          {companyName} conserve l&apos;ensemble des droits de propriété intellectuelle relatifs au
          Service, à son interface, à son code, à sa marque {appName} et à sa documentation. Aucune
          disposition des présentes CGU ne vous confère de droit de propriété sur ces éléments.
        </p>
        <p>
          Vous conservez la propriété de vos données commerciales. Vous accordez à {companyName}{' '}
          une licence limitée d&apos;utiliser ces données aux seules fins de fourniture et
          d&apos;amélioration du Service.
        </p>
      </LegalSection>

      <LegalSection title="6. Intégrations tierces">
        <p>
          Le Service peut s&apos;interconnecter avec des plateformes tierces (Shopify, Meta, prestataires
          de livraison). Votre utilisation de ces services est soumise à leurs propres conditions.
          {companyName} n&apos;est pas responsable des interruptions, modifications ou politiques
          imposées par ces tiers.
        </p>
      </LegalSection>

      <LegalSection title="7. Limitation de responsabilité">
        <p>
          Le Service est fourni «&nbsp;en l&apos;état&nbsp;». Dans les limites autorisées par la loi
          applicable, {companyName} ne saurait être tenue responsable des dommages indirects,
          pertes de chiffre d&apos;affaires, pertes de données ou manques à gagner résultant de
          l&apos;utilisation ou de l&apos;impossibilité d&apos;utiliser le Service.
        </p>
        <p>
          La responsabilité totale de {companyName} au titre du Service est limitée au montant des
          sommes effectivement payées par vous au cours des douze (12) mois précédant le fait
          générateur.
        </p>
      </LegalSection>

      <LegalSection title="8. Suspension et résiliation">
        <p>
          {companyName} se réserve le droit de suspendre ou résilier votre accès au Service, avec
          ou sans préavis, en cas de violation des présentes CGU, de risque pour la sécurité du
          Service ou sur demande des autorités compétentes.
        </p>
        <p>
          Vous pouvez résilier votre compte à tout moment en contactant{' '}
          <a href={`mailto:${contactEmail}`} className="text-brand hover:underline">
            {contactEmail}
          </a>
          . Les dispositions relatives à la propriété intellectuelle, la limitation de
          responsabilité et le droit applicable survivront à la résiliation.
        </p>
      </LegalSection>

      <LegalSection title="9. Modifications des CGU">
        <p>
          Nous pouvons modifier ces CGU à tout moment. En cas de modification substantielle, nous
          vous en informerons par e-mail ou via une notification dans le Service. La poursuite de
          l&apos;utilisation après la date d&apos;effet des modifications vaut acceptation des
          nouvelles CGU.
        </p>
      </LegalSection>

      <LegalSection title="10. Droit applicable et litiges">
        <p>
          Les présentes CGU sont régies par le droit de {governingLaw}. Tout litige relatif au
          Service sera soumis à la compétence exclusive des tribunaux tunisiens, sous réserve des
          dispositions impératives applicables aux consommateurs le cas échéant.
        </p>
      </LegalSection>

      <LegalSection title="11. Contact">
        <p>
          Pour toute question relative aux présentes CGU&nbsp;:{' '}
          <a href={`mailto:${contactEmail}`} className="text-brand hover:underline">
            {contactEmail}
          </a>
          <br />
          {companyName} — {companyAddress}
        </p>
      </LegalSection>
    </LegalPageLayout>
    </>
  )
}
