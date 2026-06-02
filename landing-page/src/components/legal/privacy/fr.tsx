'use client'

import {
  LegalCallout,
  LegalList,
  LegalSection,
  LegalSubsection,
  LegalSummaryBox,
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
  { id: 'section-1', label: 'Qui sommes-nous ?' },
  { id: 'section-2', label: 'Données collectées et sources' },
  { id: 'section-3', label: 'Finalités et bases légales du traitement' },
  { id: 'section-4', label: 'Intégration Shopify — détail du traitement' },
  { id: 'section-5', label: 'Intégration Meta Ads — détail du traitement' },
  { id: 'section-6', label: 'Partage des données' },
  { id: 'section-7', label: 'Sécurité des données' },
  { id: 'section-8', label: 'Conservation des données' },
  { id: 'section-9', label: 'Vos droits (RGPD et loi tunisienne)' },
  { id: 'section-10', label: 'Suppression des données Meta' },
  { id: 'section-11', label: 'Cookies et stockage local' },
  { id: 'section-12', label: 'Mineurs' },
  { id: 'section-13', label: 'Modifications de la politique' },
  { id: 'section-14', label: 'Contact' },
]

export function PrivacyContentFr() {
  return (
    <>
      <LegalSummaryBox title="Summary in English">
        <p>
          This Privacy Policy explains how {companyName}{' '}collects, uses, stores, and protects personal
          and business data when you use our SaaS ERP platform for COD e-commerce merchants.
        </p>
        <p>
          We process Shopify store data and Meta Ads metrics only to provide the Service, never sell
          your data, and implement mandatory GDPR webhooks for both Shopify and Meta. Data is hosted
          in the EU (Frankfurt) with strict tenant isolation.
        </p>
        <p>
          You may exercise GDPR rights (access, erasure, portability) by contacting{' '}
          <MailLink email={privacyEmail} />. Upon account closure or integration revocation, data is
          deleted within 30 days. {companyName}{' '}is not affiliated with Shopify Inc. or Meta Platforms
          Inc.
        </p>
      </LegalSummaryBox>

      <LegalCallout>{companyName}{' '}ne vend jamais vos données.</LegalCallout>

      <LegalTableOfContents title="Sommaire" items={TOC} />

      <p>
        La présente politique de confidentialité («&nbsp;Politique&nbsp;») décrit comment{' '}
        {companyName}{' '}(«&nbsp;nous&nbsp;», «&nbsp;notre&nbsp;») collecte, utilise, partage, conserve
        et protège les données personnelles et les données métier traitées via la plateforme{' '}
        {appName}{' '}(le «&nbsp;Service&nbsp;»), accessible sur{' '}
        <a href={siteUrl} className="text-brand hover:underline">
          afterlead.io
        </a>
        . Date d&apos;entrée en vigueur&nbsp;: {effectiveDate}.
      </p>

      <LegalSection id="section-1" title="1. Qui sommes-nous ?">
        <p>
          {companyName}{' '}est l&apos;éditeur d&apos;un logiciel SaaS ERP destiné aux e-commerçants
          opérant en paiement à la livraison (COD), principalement dans la région MENA.
        </p>
        <p>
          {companyName}{' '}agit en qualité de <strong className="text-foreground">responsable du traitement</strong>{' '}
          au sens du Règlement (UE) 2016/679 (RGPD) pour les données personnelles qu&apos;elle
          détermine et traite via le Service.
        </p>
        <p>
          <strong className="text-foreground">Adresse&nbsp;:</strong> {companyAddress}
          <br />
          <strong className="text-foreground">Contact vie privée / DPO&nbsp;:</strong>{' '}
          <MailLink email={privacyEmail} />
        </p>
        <p>
          {companyName}{' '}est un éditeur de logiciel indépendant. Nous ne sommes ni affiliés, ni
          approuvés, ni partenaires officiels de Shopify Inc. ou de Meta Platforms Inc.
        </p>
      </LegalSection>

      <LegalSection id="section-2" title="2. Données collectées et sources">
        <LegalSubsection title="2.1 Données de compte (fournies lors de l'inscription)">
          <LegalList
            items={[
              'Nom complet et adresse e-mail',
              'Mot de passe — stocké hashé avec bcrypt (cost factor 12), jamais en clair',
              'Connexion Google OAuth : identifiant Google, nom d’affichage et adresse e-mail',
              'Numéro de téléphone (optionnel)',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.2 Données boutique et commandes (via intégrations)">
          <LegalList
            items={[
              'Via Shopify : commandes (numéro, montant, statut, articles), informations produits, données client de livraison (nom, téléphone, adresse) transmises par votre boutique',
              'Via saisie manuelle COD : commandes créées directement dans After Lead par votre équipe',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.3 Données de confirmation COD">
          <LegalList
            items={[
              'Historique d’appels (horodatage, statut, agent assigné)',
              'Motifs de confirmation ou d’annulation',
              'Notes et commentaires des agents',
              'Numéros de téléphone clients (fournis par le marchand dans le cadre des opérations COD)',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.4 Données publicitaires Meta Ads">
          <p>Uniquement si vous connectez votre compte Meta Ads&nbsp;:</p>
          <LegalList
            items={[
              'Métriques agrégées par campagne : dépenses, impressions, clics, achats, CPM, CPC, CTR',
              'Identifiants et noms de campagnes publicitaires',
              'Devise du compte publicitaire',
            ]}
          />
          <p>{appName}{' '}n&apos;accède pas&nbsp;:</p>
          <LegalList
            items={[
              'Aux profils Facebook des utilisateurs finaux',
              'Aux audiences personnalisées (Custom Audiences)',
              'Aux créatifs publicitaires (images, vidéos, textes)',
              'Aux données personnelles des personnes ayant vu vos publicités',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.5 Données d'inventaire et logistique">
          <LegalList
            items={[
              'Produits, SKUs et niveaux de stock',
              'Mouvements de stock (entrées, sorties, retours)',
              'Entrepôts et configurations de fulfillment',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.6 Données techniques collectées automatiquement">
          <LegalList
            items={[
              'Adresse IP (sécurité et géolocalisation approximative)',
              'User-agent et type de navigateur',
              'Identifiants de session (JWT — révocables en base de données)',
              'Journaux d’activité et d’audit (actions utilisateurs)',
              'Horodatages de connexion',
            ]}
          />
        </LegalSubsection>

        <LegalSubsection title="2.7 Données financières et RH">
          <LegalList
            items={[
              'Résumés financiers (revenus, marges, coûts) saisis ou calculés dans le Service',
              'Rémunérations équipe (montants en TND saisis par le marchand)',
              'Dépenses professionnelles déclarées',
            ]}
          />
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-3" title="3. Finalités et bases légales du traitement">
        <LegalTable
          headers={['Finalité', 'Base légale']}
          rows={[
            ['Fourniture du Service ERP', 'Exécution du contrat'],
            ['Synchronisation des commandes Shopify', 'Exécution du contrat'],
            ['Affichage des métriques Meta Ads', 'Exécution du contrat'],
            ['Confirmation COD et logistique', 'Exécution du contrat'],
            ['Sécurité et prévention de la fraude', 'Intérêt légitime'],
            ['Amélioration du Service (analytics agrégés et anonymisés)', 'Intérêt légitime'],
            ['Communications de service (maintenance, incidents, facturation)', 'Intérêt légitime'],
            ['Respect des obligations légales', 'Obligation légale'],
            ['Marketing direct (newsletters, offres)', 'Consentement — le cas échéant'],
          ]}
        />
      </LegalSection>

      <LegalSection id="section-4" title="4. Intégration Shopify — détail du traitement">
        <p>
          Cette section détaille le traitement des données Shopify, conformément aux exigences du
          Shopify App Store.
        </p>
        <LegalList
          items={[
            `${appName} accède à votre boutique via OAuth 2.0 Shopify, avec votre autorisation explicite`,
            'Scopes demandés (minimum nécessaire) : read_orders, write_orders (gestion des commandes), read_products (catalogue), read_inventory (stock), read_customers (informations de livraison uniquement)',
            `${appName} ne stocke jamais les données de cartes bancaires ni les informations de paiement`,
            'Les données clients Shopify (nom, téléphone, adresse) sont utilisées exclusivement pour la livraison COD et les opérations associées',
          ]}
        />
        <p className="font-medium text-foreground">Webhooks RGPD Shopify implémentés et actifs&nbsp;:</p>
        <LegalList
          items={[
            'customers/data_request — réponse sous trente (30) jours',
            'customers/redact — suppression ou anonymisation sous trente (30) jours',
            'shop/redact — suppression totale des données de la boutique sous trente (30) jours',
          ]}
        />
        <LegalList
          items={[
            'Révocation : Admin Shopify → Applications → After Lead → Supprimer',
            'Après révocation : arrêt du traitement actif sous vingt-quatre (24) heures',
            'Suppression des données Shopify stockées sous trente (30) jours',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-5" title="5. Intégration Meta Ads — détail du traitement">
        <p>
          Cette section détaille le traitement des données Meta, conformément aux exigences de
          l&apos;App Review Meta et de la Meta Platform Policy.
        </p>
        <LegalList
          items={[
            `${appName} accède à l'API Meta Marketing avec votre autorisation explicite via OAuth Meta`,
            'Permissions demandées : ads_read (lecture des métriques de campagnes) ; ads_management uniquement si vous activez explicitement cette fonctionnalité',
            'Données lues : métriques agrégées de campagnes (dépenses, impressions, clics, achats) — aucune donnée personnelle des utilisateurs Facebook',
            'Utilisation exclusive : affichage de vos performances publicitaires dans votre dashboard After Lead',
          ]}
        />
        <p>{companyName}{' '}s&apos;engage à&nbsp;:</p>
        <LegalList
          items={[
            'Ne jamais vendre les données Meta à des tiers',
            'Ne jamais utiliser les données Meta à des fins autres que la fourniture du Service',
            'Respecter la Politique de la Plateforme Meta (Meta Platform Policy)',
            'Maintenir le webhook de suppression RGPD actif, avec vérification signed_request (HMAC) sur chaque callback',
          ]}
        />
        <LegalList
          items={[
            'Révocation : Paramètres Meta Business → Intégrations → After Lead → Supprimer l’accès ; ou Paramètres → Intégrations dans After Lead',
            'Après révocation : suppression des métriques Meta synchronisées sous trente (30) jours',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-6" title="6. Partage des données">
        <LegalCallout>{companyName}{' '}ne vend jamais vos données.</LegalCallout>
        <p>Le partage est limité aux sous-traitants strictement nécessaires au fonctionnement du Service&nbsp;:</p>
        <LegalTable
          headers={['Sous-traitant', 'Rôle', 'Localisation', 'Politique']}
          rows={[
            ['Supabase (PostgreSQL)', 'Base de données', 'UE (Francfort)', 'supabase.com/privacy'],
            ['AWS S3', 'Stockage de fichiers', 'UE', 'aws.amazon.com/privacy'],
            ['Cloudflare', 'CDN, sécurité, DNS', 'Global', 'cloudflare.com/privacy'],
            ['Shopify', 'Synchronisation boutique', 'Canada / Global', 'shopify.com/legal/privacy'],
            ['Meta Platforms', 'API publicitaire', 'États-Unis', 'facebook.com/privacy'],
          ]}
        />
        <p>
          Les transferts vers des pays tiers sont encadrés par des clauses contractuelles types (CCT)
          conformes au RGPD, ou par des mécanismes de transfert reconnus par la Commission européenne.
        </p>
      </LegalSection>

      <LegalSection id="section-7" title="7. Sécurité des données">
        <LegalCallout>Isolation technique garantie par tenant — chaque organisation n&apos;accède qu&apos;à ses propres données.</LegalCallout>
        <LegalList
          items={[
            'Chiffrement en transit : TLS 1.2+ sur toutes les connexions',
            'Mots de passe : hashés avec bcrypt (cost factor 12)',
            'Authentification : JWT avec sessions révocables en base de données',
            'Isolation des données : chaque tenant (organisation) accède uniquement à ses propres données — contrôle appliqué à chaque requête',
            'Clés API et jetons d’intégration : stockés chiffrés, jamais exposés en clair',
            'Hébergement : infrastructure dédiée Contabo EU (Allemagne)',
            'Sauvegardes : automatiques via Supabase, chiffrées',
            'Journaux d’audit : toutes les actions sensibles sont tracées',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-8" title="8. Conservation des données">
        <LegalCallout>Données supprimées sous 30 jours sur demande ou après fermeture de compte.</LegalCallout>
        <LegalTable
          headers={['Type de données', 'Durée de conservation']}
          rows={[
            ['Données de compte', 'Durée du compte actif'],
            ['Commandes et historique COD', 'Durée du compte actif'],
            ['Sessions d’authentification', '30 jours'],
            ['Journaux d’audit', '12 mois'],
            ['Métriques Meta Ads', 'Durée du compte actif (ou jusqu’à déconnexion Meta)'],
            ['Données après fermeture de compte', 'Suppression sous 30 jours'],
            ['Sauvegardes', 'Purge sous 90 jours'],
          ]}
        />
        <p>
          Sur demande de suppression, une purge complète est effectuée sous trente (30) jours. Une
          confirmation par e-mail avec numéro de référence vous est adressée lorsque le traitement
          est terminé.
        </p>
      </LegalSection>

      <LegalSection id="section-9" title="9. Vos droits (RGPD et loi tunisienne)">
        <p>
          Conformément au RGPD et à la loi tunisienne n° 2004-63 relative à la protection des
          données à caractère personnel, vous disposez des droits suivants&nbsp;:
        </p>
        <LegalList
          items={[
            'Droit d’accès : obtenir une copie de vos données',
            'Droit de rectification : corriger des données inexactes ou incomplètes',
            'Droit à l’effacement : demander la suppression de vos données',
            'Droit à la limitation : restreindre certains traitements',
            'Droit à la portabilité : recevoir vos données dans un format structuré (JSON / CSV)',
            'Droit d’opposition : vous opposer aux traitements fondés sur l’intérêt légitime',
            'Droit de retrait du consentement : à tout moment, sans affecter la licéité du traitement antérieur',
          ]}
        />
        <p>
          Pour exercer vos droits&nbsp;: <MailLink email={privacyEmail} />
          <br />
          Délai de réponse maximum&nbsp;: trente (30) jours.
        </p>
        <p className="font-medium text-foreground">Réclamation auprès d&apos;une autorité de contrôle&nbsp;:</p>
        <LegalList
          items={[
            'France / UE : CNIL — cnil.fr',
            'Tunisie : INPDP — inpdp.nat.tn',
            'Autre pays : autorité locale compétente en matière de protection des données',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-10" title="10. Suppression des données Meta spécifiquement">
        <p>
          {companyName}{' '}implémente le callback de suppression de données RGPD de Meta conformément aux
          exigences de la Meta Platform Policy&nbsp;:
        </p>
        <LegalList
          items={[
            'URL du callback : https://api.afterlead.io/meta/gdpr/deletion',
            'Vérification : signature HMAC signed_request validée sur chaque requête',
            'Délai : traitement sous soixante-douze (72) heures, suppression complète sous trente (30) jours',
            'Confirmation : code de référence fourni à Meta et, sur demande, à l’utilisateur',
          ]}
        />
        <p className="font-medium text-foreground">Pour supprimer manuellement vos données Meta&nbsp;:</p>
        <LegalList
          items={[
            'Déconnecter Meta dans Paramètres → Intégrations d\'After Lead',
            'Envoyer une demande à privacy@afterlead.io',
            'Utiliser la page afterlead.io/data-deletion (instructions de suppression — voir lien ci-dessous)',
          ]}
        />
        <p>
          Page dédiée&nbsp;:{' '}
          <a href={LEGAL_LINKS.dataDeletion} className="text-brand hover:underline">
            afterlead.io{LEGAL_LINKS.dataDeletion}
          </a>
        </p>
      </LegalSection>

      <LegalSection id="section-11" title="11. Cookies et stockage local">
        <LegalList
          items={[
            'Cookies de session : authentification uniquement (attribut httpOnly)',
            'localStorage navigateur : préférences d’interface et cache de session (aucune donnée personnelle sensible)',
            'Aucun cookie publicitaire ou de tracking tiers',
            'Aucun pixel Facebook / Meta sur nos pages marketing ou applicatives',
          ]}
        />
        <p>
          La désactivation des cookies essentiels empêche la connexion au Service. Le site vitrine
          (afterlead.io) utilise un stockage local limité aux préférences de thème et de langue.
        </p>
      </LegalSection>

      <LegalSection id="section-12" title="12. Mineurs">
        <p>
          Le Service est exclusivement destiné aux professionnels majeurs (18 ans minimum).{' '}
          {companyName}{' '}ne collecte pas sciemment de données personnelles de mineurs. Si vous
          estimez qu&apos;un mineur nous a transmis des données, contactez{' '}
          <MailLink email={privacyEmail} />.
        </p>
      </LegalSection>

      <LegalSection id="section-13" title="13. Modifications de la politique">
        <LegalList
          items={[
            'Modifications substantielles : notification par e-mail trente (30) jours avant entrée en vigueur',
            'Modifications mineures (clarifications, conformité) : mise à jour de la date en tête de page',
            'Versions antérieures disponibles sur demande à privacy@afterlead.io',
          ]}
        />
        <p>
          Nous vous invitons à consulter régulièrement cette page. La poursuite de l&apos;utilisation
          du Service après la date d&apos;effet vaut acceptation de la Politique révisée, sauf
          opposition manifestée dans les délais impartis.
        </p>
      </LegalSection>

      <LegalSection id="section-14" title="14. Contact">
        <p>
          <strong className="text-foreground">Responsable du traitement</strong>
          <br />
          {companyName}
          <br />
          {companyAddress}
        </p>
        <LegalList
          items={[
            `Privacy / RGPD : ${privacyEmail}`,
            `Contact général : ${contactEmail}`,
            'Délai de réponse : soixante-douze (72) heures pour les demandes relatives aux données ; cinq (5) jours ouvrés pour les autres demandes',
          ]}
        />
        <p>
          Documents connexes&nbsp;:{' '}
          <a href={LEGAL_LINKS.terms} className="text-brand hover:underline">
            Conditions générales d&apos;utilisation
          </a>
        </p>
      </LegalSection>
    </>
  )
}
