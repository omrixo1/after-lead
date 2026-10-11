'use client'

import {
  LegalList,
  LegalSection,
  LegalSubsection,
  LegalSummaryBox,
} from '@/components/landing/LegalPageLayout'
import { MailLink, legalVars as LEGAL } from '@/components/legal/shared'
import { LEGAL_LINKS } from '@/lib/legal'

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

export function TermsContentFr() {
  return (
    <>
      <LegalSummaryBox title="Summary in English">
        <p>
          These Terms of Service govern your use of {appName}, a SaaS ERP platform for COD e-commerce
          merchants. By creating an account, you agree to these terms, our integrations policies
          (Shopify and Meta), and our data handling practices described herein and in our Privacy
          Policy.
        </p>
        <p>
          {companyName}{' '}is an independent software vendor and is not affiliated with Shopify Inc. or
          Meta Platforms Inc. We process merchant data solely to provide the Service, implement GDPR
          webhooks for Shopify and Meta, and delete data upon disconnection or account termination.
          Contact: <MailLink email={contactEmail} />.
        </p>
      </LegalSummaryBox>

      <p>
        Les présentes conditions générales d&apos;utilisation («&nbsp;CGU&nbsp;») régissent l&apos;accès
        et l&apos;utilisation de la plateforme {appName}{' '}(le «&nbsp;Service&nbsp;»), accessible via{' '}
        <a href={siteUrl} className="text-brand hover:underline">
          {siteUrl.replace('https://', '')}
        </a>{' '}
        et l&apos;application associée. Le Service est opéré par {companyName},{' '}
        {companyAddress} ({companyContactLine}). En créant un compte ou en utilisant le Service, vous
        acceptez les présentes CGU. Date d&apos;entrée en vigueur&nbsp;: {effectiveDate}.
      </p>

      <LegalSection id="section-1" title="1. Présentation du Service">
        <p>
          {appName}{' '}est une plateforme ERP (Enterprise Resource Planning) en mode SaaS, conçue pour les
          marchands e-commerce opérant en paiement à la livraison (COD) dans la région MENA (Maghreb,
          Afrique du Nord et marchés associés).
        </p>
        <p>Le Service comprend notamment&nbsp;:</p>
        <LegalList
          items={[
            'La gestion des commandes et le suivi du cycle de vie commercial',
            'La confirmation COD (appels agents, file de traitement, taux de confirmation)',
            'Les opérations logistiques (préparation, expédition, livraison, retours)',
            'Les analytics et tableaux de bord (performance commerciale, ROAS, KPIs opérationnels)',
            "L'intégration Shopify (synchronisation commandes, produits, inventaire)",
            "L'intégration Meta Ads (métriques publicitaires agrégées, dépenses, performance campagnes)",
          ]}
        />
        <p>
          {companyName}{' '}est un éditeur de logiciel indépendant («&nbsp;independent software vendor&nbsp;»).
          Le Service n&apos;est ni affilié, ni approuvé, ni parrainé par Shopify Inc. ou Meta Platforms
          Inc. Toute référence à Shopify ou Meta désigne des services tiers soumis à leurs propres
          conditions.
        </p>
      </LegalSection>

      <LegalSection id="section-2" title="2. Accès au Service et création de compte">
        <LegalSubsection title="a) Éligibilité">
          <p>
            Le Service est réservé aux professionnels, commerçants et organisations disposant de la
            capacité juridique pour contracter. Vous déclarez agir dans le cadre de votre activité
            professionnelle.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Exactitude des informations">
          <p>
            Vous vous engagez à fournir des informations exactes, complètes et à jour lors de
            l&apos;inscription et à les maintenir à jour. {companyName}{' '}peut suspendre un compte en cas
            d&apos;informations manifestement fausses ou incomplètes.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Compte organisation (tenant)">
          <p>
            Un compte principal correspond à une organisation («&nbsp;tenant&nbsp;»). Un seul compte
            organisation est autorisé par entité commerciale, sauf accord écrit contraire de{' '}
            {companyName}.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Sous-comptes">
          <p>
            Le propriétaire du compte peut créer des sous-comptes pour les membres de son équipe, avec
            des rôles et permissions définis. Le propriétaire demeure responsable de l&apos;ensemble des
            actions effectuées sous le compte organisation et ses sous-comptes.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Authentification">
          <p>
            L&apos;accès au Service est possible via adresse e-mail et mot de passe, et/ou via Google
            OAuth, selon les options proposées. Vous êtes seul responsable de la confidentialité de vos
            identifiants et de toute activité réalisée sous votre compte.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-3" title="3. Abonnement et facturation">
        <LegalSubsection title="a) Formules d'abonnement">
          <p>
            Le Service est proposé sous forme d&apos;abonnements payants (mensuels ou annuels), selon
            les formules et tarifs en vigueur publiés sur {siteUrl} ou communiqués lors de la
            souscription.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Paiement">
          <p>
            Les sommes dues sont exigibles aux dates indiquées sur la facture ou dans l&apos;interface
            de facturation. Le non-paiement à l&apos;échéance ouvre un délai de grâce de sept (7) jours
            calendaires, après quoi {companyName}{' '}peut suspendre l&apos;accès au Service jusqu&apos;à
            régularisation.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Absence de remboursement">
          <p>
            Sauf disposition légale impérative contraire, aucun remboursement n&apos;est accordé pour
            une période d&apos;abonnement entamée ou partiellement consommée.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Modification des tarifs">
          <p>
            {companyName}{' '}peut modifier ses tarifs moyennant un préavis de trente (30) jours par
            e-mail ou notification in-app. Les nouveaux tarifs s&apos;appliquent au renouvellement
            suivant la date d&apos;effet, sauf résiliation préalable.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Résiliation par le client">
          <p>
            Vous pouvez résilier votre abonnement à tout moment via les paramètres du compte ou par
            e-mail à <MailLink email={contactEmail} />. La résiliation prend effet à la fin de la période
            de facturation en cours.
          </p>
        </LegalSubsection>
        <LegalSubsection title="f) Export des données">
          <p>
            Après résiliation, un export de vos données métier reste disponible pendant trente (30)
            jours, sous réserve de demande via <MailLink email={contactEmail} />{' '}ou les fonctionnalités
            d&apos;export du Service, puis suppression conformément à la section&nbsp;11.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-4" title="4. Utilisation du Service et obligations">
        <p>Vous vous engagez à utiliser le Service de manière licite et conforme aux présentes CGU.</p>
        <LegalList
          items={[
            'Ne pas utiliser le Service à des fins illégales, frauduleuses, trompeuses ou abusives',
            'Ne pas tenter de procéder à de l’ingénierie inverse, décompiler ou extraire le code source du Service',
            'Ne pas accéder sans autorisation aux comptes, données ou systèmes d’autres utilisateurs',
            'Ne pas partager vos identifiants, clés API ou jetons d’intégration avec des tiers non autorisés',
            'Maintenir la sécurité de vos accès, appareils et intégrations connectées (Shopify, Meta, etc.)',
            'Ne traiter via le Service que des données pour lesquelles vous disposez d’une base légale appropriée',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-5" title="5. Intégration Shopify">
        <p>
          Cette section régit l&apos;utilisation de l&apos;API Shopify par {appName}, conformément aux
          exigences du Shopify App Store et aux obligations applicables en matière de protection des
          données.
        </p>
        <LegalSubsection title="a) Connexion OAuth 2.0">
          <p>
            {appName}{' '}accède à la boutique Shopify du marchand via le protocole OAuth 2.0, avec
            l&apos;autorisation explicite du marchand lors de l&apos;installation ou de la connexion de
            l&apos;application.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Scopes (permissions) demandés">
          <p>
            {appName}{' '}demande uniquement les permissions strictement nécessaires à la fourniture du
            Service, notamment&nbsp;: <code className="text-foreground">read_orders</code>,{' '}
            <code className="text-foreground">read_products</code>,{' '}
            <code className="text-foreground">write_orders</code>,{' '}
            <code className="text-foreground">read_inventory</code> (liste non exhaustive, limitée au
            minimum requis selon les fonctionnalités activées).
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Données Shopify accédées">
          <p>Les données accédées comprennent notamment&nbsp;:</p>
          <LegalList
            items={[
              'Commandes (statut, articles, montants, historique opérationnel)',
              'Produits et variantes (référence, SKU, attributs nécessaires aux opérations)',
              'Données clients limitées au nom, téléphone et adresse de livraison, strictement pour l’exécution des commandes COD',
            ]}
          />
          <p>
            {appName}{' '}n&apos;accède pas aux données de cartes bancaires ni aux informations de paiement
            traitées par Shopify Payments ou tout autre prestataire de paiement.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Webhooks obligatoires RGPD (Shopify)">
          <p>{companyName}{' '}a implémenté et maintient actifs les webhooks obligatoires suivants&nbsp;:</p>
          <LegalList
            items={[
              'customers/data_request — fourniture des données du client concerné dans un délai maximal de trente (30) jours',
              'customers/redact — suppression ou anonymisation des données du client concerné dans un délai maximal de trente (30) jours',
              'shop/redact — suppression de l’ensemble des données du marchand associées à la boutique dans un délai maximal de trente (30) jours',
            ]}
          />
        </LegalSubsection>
        <LegalSubsection title="e) Révocation et cessation du traitement">
          <p>
            Le marchand peut révoquer l&apos;accès de {appName}{' '}à tout moment depuis l&apos;administration
            Shopify (Applications installées). Dès révocation, {companyName}{' '}cesse le traitement actif
            des données Shopify dans un délai maximal de vingt-quatre (24) heures, sous réserve des
            obligations légales de conservation et des webhooks de suppression.
          </p>
        </LegalSubsection>
        <LegalSubsection title="f) Finalité d'utilisation">
          <p>
            Les données Shopify sont utilisées exclusivement pour fournir le Service au marchand
            (gestion des commandes, logistique, analytics opérationnels). Elles ne sont ni vendues, ni
            louées, ni utilisées à des fins publicitaires tierces.
          </p>
        </LegalSubsection>
        <LegalSubsection title="g) Responsabilités du marchand">
          <p>
            Le marchand est responsable de disposer des bases légales pour le traitement des données
            de ses clients, d&apos;informer ses clients conformément au RGPD et aux lois locales, et de
            respecter les conditions d&apos;utilisation de Shopify.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-6" title="6. Intégration Meta Ads">
        <p>
          Cette section régit l&apos;utilisation des APIs Meta (Facebook) par {appName}, en conformité
          avec la Meta Platform Policy et les exigences de l&apos;App Review Meta.
        </p>
        <LegalSubsection title="a) Autorisation explicite">
          <p>
            {appName}{' '}accède à l&apos;API Meta Ads uniquement après autorisation explicite de
            l&apos;utilisateur via Meta OAuth. L&apos;utilisateur peut révoquer cette autorisation à
            tout moment depuis les paramètres Meta ou depuis {appName}{' '}(Paramètres → Intégrations).
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Données Meta accédées">
          <p>
            Les données accédées se limitent aux métriques agrégées de performance publicitaire, notamment&nbsp;:
            dépenses publicitaires, impressions, clics, achats et conversions par campagne, dans la
            mesure autorisée par les permissions accordées.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Données Meta non accédées">
          <p>{appName}{' '}n&apos;accède pas&nbsp;:</p>
          <LegalList
            items={[
              'Aux profils Facebook ni aux données personnelles des utilisateurs finaux de Facebook',
              'Aux données d’audience, Custom Audiences ou listes de clients Meta',
              'Au contenu créatif des publicités (images, vidéos, textes) au-delà de ce qui est strictement nécessaire aux métriques',
              'À toute donnée non expressément autorisée par l’utilisateur via les permissions OAuth',
            ]}
          />
        </LegalSubsection>
        <LegalSubsection title="d) Finalité et interdiction de revente">
          <p>
            Les données Meta sont utilisées exclusivement pour afficher des indicateurs de performance
            au marchand dans {appName}. {companyName}{' '}ne vend, ne loue, ne partage ni n&apos;exploite
            les données Meta à d&apos;autres fins commerciales, y compris la revente à des tiers, la
            publicité comportementale ou l&apos;enrichissement de bases de données.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Conformité Meta Platform Policy">
          <p>{companyName}{' '}s&apos;engage à respecter la Meta Platform Policy, notamment&nbsp;:</p>
          <LegalList
            items={[
              'Mise en œuvre et maintien du webhook de suppression de données RGPD (Data Deletion Callback)',
              'Vérification du signed_request sur les callbacks de suppression de données émis par Meta',
              'Minimisation des permissions : seules les autorisations nécessaires sont demandées',
              'Respect des limitations d’usage des données imposées par Meta',
            ]}
          />
        </LegalSubsection>
        <LegalSubsection title="f) Déconnexion et suppression">
          <p>
            Lors de la déconnexion de l&apos;intégration Meta, l&apos;ensemble des métriques et données
            Meta stockées par {appName}{' '}pour ce compte est supprimé dans un délai maximal de trente (30)
            jours, sous réserve des obligations légales impératives de conservation.
          </p>
        </LegalSubsection>
        <LegalSubsection title="g) Droits des utilisateurs">
          <p>
            L&apos;utilisateur peut à tout moment consulter les permissions accordées, les modifier ou
            les révoquer via Meta. Pour toute demande relative aux données traitées par {appName}{' '}en
            lien avec Meta, contactez <MailLink email={privacyEmail} />.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-7" title="7. Données et confidentialité">
        <LegalSubsection title="a) Bases légales">
          <p>
            Le traitement des données personnelles repose principalement sur l&apos;exécution du contrat
            (fourniture du Service) et, le cas échéant, sur l&apos;intérêt légitime de {companyName}{' '}à
            sécuriser et améliorer le Service.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Politique de confidentialité">
          <p>
            Les modalités détaillées de collecte, traitement, conservation et droits des personnes
            sont décrites dans la{' '}
            <a href={LEGAL_LINKS.privacy} className="text-brand hover:underline">
              Politique de confidentialité
            </a>{' '}
            disponible sur {siteUrl}{LEGAL_LINKS.privacy}.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Hébergement et isolation">
          <p>
            Les données sont hébergées au sein de l&apos;Union européenne (infrastructure Supabase /
            AWS, région Francfort). Chaque tenant bénéficie d&apos;une isolation logique&nbsp;: un
            compte n&apos;accède qu&apos;aux données de son organisation.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Absence de vente de données">
          <p>
            {companyName}{' '}ne vend ni ne loue les données personnelles ou métier de ses utilisateurs à
            des tiers, y compris les données issues de Shopify ou Meta.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Portabilité et conservation">
          <p>
            Un export des données est disponible sur demande. En cas de résiliation du compte, les
            données sont supprimées dans un délai maximal de trente (30) jours après la période
            d&apos;export, sauf obligation légale contraire.
          </p>
        </LegalSubsection>
        <LegalSubsection title="f) Droits RGPD">
          <p>
            Conformément au RGPD, vous disposez des droits d&apos;accès, de rectification, d&apos;effacement,
            de limitation, d&apos;opposition et de portabilité. Exercice des droits&nbsp;:{' '}
            <MailLink email={privacyEmail} />.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-8" title="8. Propriété intellectuelle">
        <LegalList
          items={[
            `${companyName} détient l'ensemble des droits de propriété intellectuelle relatifs à la plateforme, au code source, à l'interface, à la documentation et à la marque « ${appName} »`,
            'Vous conservez la propriété de vos données commerciales et contenus métier',
            `Vous accordez à ${companyName} une licence limitée, non exclusive et révocable d'utiliser vos données aux seules fins de fourniture, maintenance et amélioration du Service`,
            'Aucune licence ne vous est accordée sur le code source ou les composants internes de la plateforme',
            `La marque « ${appName} » et les signes distinctifs associés ne peuvent être utilisés sans consentement écrit préalable de ${companyName}`,
          ]}
        />
      </LegalSection>

      <LegalSection id="section-9" title="9. Disponibilité et niveau de service">
        <LegalList
          items={[
            'Objectif de disponibilité mensuelle : 99,5 %, hors maintenance planifiée',
            'Les maintenances programmées sont, dans la mesure du possible, annoncées au minimum vingt-quatre (24) heures à l’avance',
            `${companyName} n'est pas responsable des interruptions imputables à des tiers (Shopify, Meta, Cloudflare, opérateurs réseau, etc.)`,
            'Aucune compensation SLA n\'est incluse dans les formules standard ; un SLA entreprise peut être proposé sur demande écrite',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-10" title="10. Limitation de responsabilité">
        <p>
          Le Service est fourni «&nbsp;en l&apos;état&nbsp;» et «&nbsp;sous réserve de disponibilité&nbsp;».
          Dans les limites autorisées par la loi applicable, {companyName}{' '}exclut toute garantie implicite,
          notamment de qualité marchande ou d&apos;adéquation à un usage particulier.
        </p>
        <LegalList
          items={[
            `${companyName} ne saurait être tenue responsable des dommages indirects, pertes de chiffre d'affaires, pertes de profits, pertes de données ou décisions commerciales prises sur la base des analytics affichés`,
            'La responsabilité totale cumulée de ' +
              companyName +
              ' au titre du Service est plafonnée au montant des sommes effectivement payées par vous au cours des douze (12) mois précédant le fait générateur',
            'Vous êtes responsable de l\'exactitude des données saisies, importées ou synchronisées dans le Service',
            'Vous demeurez seul responsable du respect de vos obligations légales (fiscalité, protection des consommateurs, e-commerce, télémarketing, etc.)',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-11" title="11. Suspension et résiliation">
        <LegalSubsection title={`a) Suspension par ${companyName}`}>
          <p>
            {companyName}{' '}peut suspendre ou limiter l&apos;accès au Service en cas de violation des CGU,
            de non-paiement après expiration du délai de grâce, de risque avéré pour la sécurité du
            Service ou sur requête d&apos;une autorité compétente.
          </p>
        </LegalSubsection>
        <LegalSubsection title="b) Suspension immédiate">
          <p>
            Une suspension immédiate, sans préavis, peut intervenir en cas d&apos;usage frauduleux,
            d&apos;activité illégale, de tentative d&apos;intrusion ou de compromission des intégrations
            tierces.
          </p>
        </LegalSubsection>
        <LegalSubsection title="c) Résiliation par l'utilisateur">
          <p>
            Vous pouvez résilier votre compte à tout moment via les Paramètres du Service ou par e-mail
            à <MailLink email={contactEmail} />.
          </p>
        </LegalSubsection>
        <LegalSubsection title="d) Conséquences de la résiliation">
          <p>
            À la résiliation, une fenêtre d&apos;export de trente (30) jours est ouverte. Passé ce délai,
            l&apos;ensemble des données du tenant est supprimé de manière permanente, sous réserve des
            obligations légales impératives.
          </p>
        </LegalSubsection>
        <LegalSubsection title="e) Survie des clauses">
          <p>
            Les dispositions relatives à la propriété intellectuelle, la limitation de responsabilité,
            le droit applicable, la confidentialité et toute obligation née avant la résiliation
            survivent à la fin du contrat.
          </p>
        </LegalSubsection>
      </LegalSection>

      <LegalSection id="section-12" title="12. Modifications des CGU">
        <LegalList
          items={[
            'Les modifications substantielles font l’objet d’un préavis de trente (30) jours par e-mail ou notification in-app',
            'Les modifications mineures (clarifications, mises en conformité réglementaire, formatage) peuvent être notifiées uniquement dans l’application',
            'La poursuite de l’utilisation du Service après la date d’effet vaut acceptation des CGU modifiées',
            'En cas de désaccord, vous pouvez résilier votre compte avant la date d’effet des modifications',
          ]}
        />
      </LegalSection>

      <LegalSection id="section-13" title="13. Droit applicable et règlement des litiges">
        <p>
          Les présentes CGU sont régies par le droit tunisien. Tout litige relatif au Service relève de
          la compétence exclusive des tribunaux de Tunis, sous réserve des dispositions impératives de
          protection des consommateurs applicables dans le pays de résidence de l&apos;utilisateur, le
          cas échéant.
        </p>
      </LegalSection>

      <LegalSection id="section-14" title="14. Contact et réclamations">
        <LegalList
          items={[
            `Demandes générales : ${contactEmail}`,
            `Données personnelles / RGPD : ${privacyEmail}`,
            `Questions juridiques : ${legalEmail}`,
            'Délai de réponse visé : cinq (5) jours ouvrés pour les demandes générales ; soixante-douze (72) heures pour les demandes relatives aux données personnelles',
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
