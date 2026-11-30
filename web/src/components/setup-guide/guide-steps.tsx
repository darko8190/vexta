"use client";

import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { LogoCard } from "@/components/company/company-info-section";
import { GalleriesSection } from "@/components/company/galleries-section";
import { PageBuilderSection } from "@/components/company/page-builder-section";
import { LocationsSection } from "@/components/hr/locations-section";
import { AiAssistantCard } from "@/components/settings/ai-assistant-card";
import { BillingSettingsCard } from "@/components/settings/billing-settings-card";
import { BrandColorCard } from "@/components/settings/brand-color-card";
import { DefaultEmailPreview, EmailTemplateCard } from "@/components/settings/email-template-card";
import type { BillingSettings } from "@/hooks/use-billing-settings";
import { JobApplicationRecipientsCard } from "@/components/hr/application-recipients";
import { LeaveSettingsCard, RolesCard } from "@/components/settings/roles-card";
import { HourlyRateCard } from "@/components/settings/hourly-rate-card";
import { InvoiceAutoFeesCard } from "@/components/settings/invoice-auto-fees-card";
import { SendCopiesCard } from "@/components/settings/send-copies-card";
import { TimeClocksCard } from "@/components/settings/time-clocks-card";
import { MarginModeCard } from "@/components/settings/margin-mode-card";
import { McpKeysCard } from "@/components/settings/mcp-keys-card";
import { OnlinePaymentsCard } from "@/components/settings/online-payments-card";
import { PayPalCard } from "@/components/settings/paypal-card";
import { PricePoliciesCard } from "@/components/settings/price-policies-card";
import { InvoiceReminderCard, QuoteReminderCard, QuoteTermsCard } from "@/components/settings/quote-settings-cards";
import { QuoteResponsesCard } from "@/components/settings/quote-responses-card";
import { MenuVisibilityCard } from "@/components/settings/menu-visibility-card";
import { WageClassificationsCard } from "@/components/settings/wage-classifications-card";
import {
  GuidedCompanyContact,
  GuidedCompanyName,
  GuidedPublicContent,
  GuidedPublicStyle,
  GuidedPublicText,
  GuidedPublish,
} from "@/components/setup-guide/guided-forms";
import { useCompanyProfileQuery } from "@/hooks/use-company";
import { AssignmentSettingsCard } from "@/components/settings/assignment-settings-card";
import { AutoLinesCard, LabourModeCard, NamedListCard } from "@/components/settings/project-settings-cards";
import type { GuideAnswer } from "@/hooks/use-setup-guide";

/**
 * Every step of the setup guide, in order.
 *
 * EVERY NEW SETTING GETS A STEP HERE. Write it for somebody who has never used a management
 * application: a question they can answer, a few words on why it matters, and an example.
 *
 * - `ask` turns the step into a yes/no question first. "Oui" shows the form, "Non" moves on.
 *   A step with `ask` and no `render` only records the answer, for the steps after it to read
 *   through `when`.
 * - `selfAdvancing` marks a form that saves and moves on by itself (it calls `onDone`). Without
 *   it the form is an ordinary settings card with its own save button, and the guide shows a
 *   Continuer button below it.
 * - The key is stored with the owner's progress: never rename one, or the step reads as new.
 */
export interface GuideStep {
  key: string;
  /** The heading the step is listed under. */
  group: string;
  /** Short, for the list of steps. */
  title: string;
  /** The question asked, in plain words. */
  question: string;
  /** Why it matters, said simply. One or two short paragraphs. */
  explain: ReactNode;
  ask?: { yes: string; no: string; /** Said when the answer is no, so nobody wonders what happens. */ noNote?: string };
  when?: (answers: Record<string, GuideAnswer>) => boolean;
  render?: (props: { onDone: () => void }) => ReactNode;
  selfAdvancing?: boolean;
  /** True when a setting chosen earlier already covers this step: it is left out of the guide. */
  skip?: (settings: BillingSettings | undefined) => boolean;
}

function WithProfile({ children }: { children: (profile: NonNullable<ReturnType<typeof useCompanyProfileQuery>["data"]>) => ReactNode }) {
  const { data } = useCompanyProfileQuery();
  return data ? <>{children(data)}</> : <Skeleton className="h-40 w-full" />;
}

const wantsPublicPage = (answers: Record<string, GuideAnswer>) => answers["page-publique"] === "oui";

export const guideSteps: GuideStep[] = [
  // ---- Votre entreprise ----
  {
    key: "entreprise-nom",
    group: "Votre entreprise",
    title: "Nom et description",
    question: "Comment s'appelle votre entreprise ?",
    explain: "Ce nom apparaît en haut de vos factures, de vos soumissions et de vos courriels. Ajoutez une phrase pour dire ce que vous faites.",
    render: ({ onDone }) => <GuidedCompanyName onDone={onDone} />,
    selfAdvancing: true,
  },
  {
    key: "entreprise-contact",
    group: "Votre entreprise",
    title: "Coordonnées",
    question: "Comment vos clients peuvent-ils vous joindre ?",
    explain: "Votre courriel et votre téléphone sont écrits sur chaque facture et chaque soumission, pour que vos clients sachent qui appeler.",
    render: ({ onDone }) => <GuidedCompanyContact onDone={onDone} />,
    selfAdvancing: true,
  },
  {
    key: "entreprise-logo",
    group: "Votre entreprise",
    title: "Logo",
    question: "Avez-vous un logo ?",
    explain: "Votre logo est imprimé sur vos factures et vos soumissions. Une image PNG ou JPEG de moins de 2 Mo fait l'affaire.",
    ask: { yes: "Oui, je l'ajoute", no: "Pas pour l'instant", noNote: "Votre nom sera écrit à la place. Vous pourrez l'ajouter plus tard." },
    render: () => <WithProfile>{(profile) => <LogoCard profile={profile} />}</WithProfile>,
  },
  {
    key: "entreprise-couleur",
    group: "Votre entreprise",
    title: "Couleur",
    question: "Votre entreprise a-t-elle une couleur ?",
    explain: "Si votre entreprise a une couleur (celle de votre logo, de vos camions…), Vexta l'utilise sur vos documents et votre page.",
    ask: { yes: "Oui, je la choisis", no: "Non, garder le bleu", noNote: "Vexta garde son bleu. Vous pourrez changer plus tard." },
    render: () => <WithProfile>{(profile) => <BrandColorCard profile={profile} />}</WithProfile>,
  },
  {
    key: "entreprise-lieux",
    group: "Votre entreprise",
    title: "Adresses",
    question: "Où se trouve votre entreprise ?",
    explain:
      "L'adresse principale est imprimée sur vos documents. Ajoutez aussi vos autres lieux (entrepôt, atelier, deuxième bureau) si vous en avez : vos employés pourront s'y rattacher.",
    render: () => <LocationsSection />,
  },

  // ---- Page publique ----
  {
    key: "page-publique",
    group: "Page publique",
    title: "Avoir une page publique",
    question: "Voulez-vous une page publique ?",
    explain: (
      <>
        <p>
          C&apos;est un petit site web pour votre entreprise, déjà prêt. Les gens y trouvent qui vous êtes, comment vous joindre et,
          si vous le voulez, vos produits, vos offres d&apos;emploi et vos photos.
        </p>
        <p className="mt-2">Elle est gratuite et incluse. Vous n&apos;avez pas besoin de savoir faire un site.</p>
      </>
    ),
    ask: { yes: "Oui, je veux une page", no: "Non merci", noNote: "Aucune page ne sera visible. Vous pourrez en créer une plus tard dans Paramètres." },
  },
  {
    key: "page-texte",
    group: "Page publique",
    title: "Ce que dit votre page",
    question: "Que voulez-vous dire aux visiteurs ?",
    explain: "Quelques phrases simples suffisent. Imaginez que vous vous présentez à un nouveau client.",
    when: wantsPublicPage,
    render: ({ onDone }) => <GuidedPublicText onDone={onDone} />,
    selfAdvancing: true,
  },
  {
    key: "page-contenu",
    group: "Page publique",
    title: "Ce que montre votre page",
    question: "Que voulez-vous montrer sur votre page ?",
    explain: "Cochez ce que les visiteurs peuvent voir. Tout ce qui n'est pas coché reste privé.",
    when: wantsPublicPage,
    render: ({ onDone }) => <GuidedPublicContent onDone={onDone} />,
    selfAdvancing: true,
  },
  {
    key: "page-style",
    group: "Page publique",
    title: "Apparence",
    question: "Quel style préférez-vous ?",
    explain: "Le contenu reste le même, seule la mise en page change. Tous les styles utilisent votre couleur et votre logo.",
    when: wantsPublicPage,
    render: ({ onDone }) => <GuidedPublicStyle onDone={onDone} />,
    selfAdvancing: true,
  },
  {
    key: "page-galeries",
    group: "Page publique",
    title: "Photos",
    question: "Voulez-vous montrer des photos de vos réalisations ?",
    explain: "Des photos de vos travaux donnent confiance. Créez une galerie, puis ajoutez-y vos images.",
    when: wantsPublicPage,
    ask: { yes: "Oui, j'ajoute des photos", no: "Pas maintenant" },
    render: () => <GalleriesSection canEdit />,
  },
  {
    key: "page-constructeur",
    group: "Page publique",
    title: "Disposition de la page",
    question: "Voulez-vous placer vous-même le contenu de votre page ?",
    explain:
      "Sans rien faire, Vexta dispose votre page pour vous. Si vous préférez, ajoutez des sections de 1 à 12 colonnes et choisissez ce que chaque colonne montre : un texte, une photo, vos produits, vos offres d'emploi ou un formulaire. Vous voyez la page telle qu'elle sera en ligne pendant que vous la modifiez.",
    when: wantsPublicPage,
    ask: { yes: "Oui, je dispose ma page", no: "Laisser Vexta s'en occuper" },
    render: () => <PageBuilderSection canEdit />,
  },
  {
    key: "page-publier",
    group: "Page publique",
    title: "Mettre en ligne",
    question: "Votre page est prête à être vue ?",
    explain: "Ouvrez-la pour voir ce que vos visiteurs verront. Mettez-la en ligne quand elle vous plaît.",
    when: wantsPublicPage,
    render: ({ onDone }) => <GuidedPublish onDone={onDone} />,
    selfAdvancing: true,
  },

  // ---- Facturation ----
  {
    key: "facturation-taxes",
    group: "Facturation",
    title: "Taxes et numéros",
    question: "Quelles taxes chargez-vous ?",
    explain:
      "Vexta a besoin de vos numéros de TPS et de TVQ (si vous en avez) et de la façon de numéroter vos factures. C'est obligatoire avant d'envoyer votre première facture.",
    render: () => <BillingSettingsCard />,
  },
  {
    key: "facturation-relances",
    group: "Facturation",
    title: "Relances de paiement",
    question: "Voulez-vous que Vexta rappelle les clients qui n'ont pas payé ?",
    explain: "Quand une facture est en retard, Vexta peut envoyer un courriel de rappel poli à votre place.",
    ask: { yes: "Oui, rappeler pour moi", no: "Non, je m'en occupe", noNote: "Aucun rappel ne sera envoyé automatiquement." },
    render: () => <InvoiceReminderCard />,
  },
  {
    key: "facturation-frais",
    group: "Facturation",
    title: "Frais automatiques",
    question: "Ajoutez-vous des frais sur toutes vos factures ?",
    explain: "Par exemple des frais d'administration ou de déplacement. Vexta peut les ajouter tout seul sur chaque facture, ou seulement sur les factures de projet.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <InvoiceAutoFeesCard />,
  },

  // ---- Soumissions ----
  {
    key: "soumissions-conditions",
    group: "Soumissions",
    title: "Conditions",
    question: "Voulez-vous écrire vos conditions sur vos soumissions ?",
    explain: "Par exemple le dépôt demandé, les délais ou la garantie. Elles sont imprimées au-dessus de la signature du client.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <QuoteTermsCard />,
  },
  {
    key: "soumissions-relances",
    group: "Soumissions",
    title: "Relances",
    question: "Voulez-vous relancer les clients qui ne répondent pas à une soumission ?",
    explain: "Si un client ne répond pas après quelques jours, Vexta peut lui renvoyer la soumission avec un petit rappel.",
    ask: { yes: "Oui", no: "Non", noNote: "Aucune relance ne sera envoyée automatiquement." },
    render: () => <QuoteReminderCard />,
  },
  {
    key: "soumissions-reponses",
    group: "Soumissions",
    title: "Réponses du client",
    question: "Que peuvent répondre vos clients depuis le courriel ?",
    explain: "Vos clients peuvent accepter une soumission, demander un changement ou la refuser en un clic. Choisissez ce que vous leur permettez.",
    render: () => <QuoteResponsesCard />,
  },

  // ---- Courriels ----
  {
    key: "courriels",
    group: "Courriels",
    title: "Vos messages",
    question: "Voulez-vous écrire vos propres messages d'envoi ?",
    explain: (
      <div className="space-y-3">
        <p>Quand vous envoyez une facture ou une soumission, un court message l&apos;accompagne. Vexta en a un déjà prêt. Voici à quoi il ressemble :</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <DefaultEmailPreview kind="facture" />
          <DefaultEmailPreview kind="soumission" />
        </div>
      </div>
    ),
    ask: { yes: "Oui, je les écris", no: "Non, celui de Vexta me va", noNote: "Vexta utilisera son message déjà prêt." },
    render: () => (
      <div className="space-y-4">
        <EmailTemplateCard kind="facture" />
        <EmailTemplateCard kind="soumission" />
      </div>
    ),
  },

  {
    key: "courriels-copies",
    group: "Courriels",
    title: "En copie",
    question: "Voulez-vous qu'un administrateur/employé reçoive une copie des factures et des soumissions envoyées ?",
    explain: "Par exemple votre comptable ou la personne qui fait le suivi. Elle reçoit aussi une copie des relances. Vous pourrez toujours la décocher au moment d'envoyer.",
    ask: { yes: "Oui", no: "Non" },
    render: () => (
      <div className="space-y-4">
        <SendCopiesCard kind="facture" />
        <SendCopiesCard kind="soumission" />
      </div>
    ),
  },

  // ---- Paiements ----
  {
    key: "paiements-carte",
    group: "Paiements",
    title: "Carte de crédit",
    question: "Voulez-vous être payé par carte de crédit ?",
    explain: "Vos clients paient leur facture en ligne avec leur carte. L'argent arrive dans votre compte par Stripe, un service de paiement sécurisé.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <OnlinePaymentsCard />,
  },
  {
    key: "paiements-paypal",
    group: "Paiements",
    title: "PayPal",
    question: "Voulez-vous être payé par PayPal ?",
    explain: "Certains clients préfèrent payer avec leur compte PayPal.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <PayPalCard />,
  },

  // ---- Taux et prix ----
  {
    key: "taux-horaire",
    group: "Taux et prix",
    title: "Taux horaire",
    question: "Combien chargez-vous de l'heure ?",
    explain: "Choisissez un taux fixe, ou le prix de chaque classement (apprenti, compagnon…). Le montant est proposé chaque fois que vous facturez des heures, et le coûtant sert à calculer le profit de vos projets.",
    render: () => <HourlyRateCard withClassifications />,
  },
  {
    key: "taux-classements",
    group: "Taux et prix",
    title: "Classements",
    question: "Payez-vous vos employés selon leur classement ?",
    explain: "Par exemple apprenti, compagnon ou contremaître, chacun avec son salaire et le prix que vous chargez. Vous choisissez le classement sur le projet.",
    ask: { yes: "Oui", no: "Non" },
    // Charging by classification fills them in the Taux horaire step itself.
    skip: (settings) => settings?.hourlyRateMode === "Classement",
    render: () => <WageClassificationsCard />,
  },
  {
    key: "marge-mode",
    group: "Taux et prix",
    title: "Calcul de la marge",
    question: "Comment calculez-vous votre marge ?",
    explain: "Votre marge, c'est ce que vous gagnez sur ce que vous vendez. Choisissez la façon que vous utilisez déjà ; les exemples vous aident.",
    render: () => <MarginModeCard />,
  },
  {
    key: "marge-politiques",
    group: "Taux et prix",
    title: "Politiques de prix",
    question: "Avez-vous des règles pour fixer vos prix ?",
    explain: "Par exemple « Client régulier » avec une marge de 25 %. Vous la choisissez sur un projet ou une facture, et Vexta calcule les prix de vente.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <PricePoliciesCard />,
  },

  // ---- Projets ----
  {
    key: "projets-main-doeuvre",
    group: "Projets",
    title: "Entrée des heures",
    question: "Comment vos employés entrent-ils leurs heures ?",
    explain:
      "En saisie manuelle, l'employé écrit l'heure de début et l'heure de fin. En punch, il appuie sur Commencer, Mettre en pause, Continuer et Terminer, et Vexta calcule les heures.",
    render: () => <LabourModeCard />,
  },
  {
    key: "projets-assignations",
    group: "Projets",
    title: "Rapport des employés",
    question: "Vos employés remplissent-ils un formulaire à la fin du travail ?",
    explain:
      "Sans formulaire, l'employé ajoute lui-même ses heures, son matériel, ses équipements et ses dépenses. Avec le formulaire, il répond à quelques questions et Vexta place les réponses dans le projet. Vous pouvez ajouter vos propres questions.",
    ask: { yes: "Oui", no: "Non" },
    // « Oui » means the form: it is chosen as the step opens.
    render: () => <AssignmentSettingsCard startWith="Formulaire" />,
  },
  {
    key: "projets-horodateurs",
    group: "Projets",
    title: "Horodateurs",
    question: "Voulez-vous un horodateur où vos employés entrent leur code ?",
    explain:
      "Une tablette ou un ordinateur installé à l'atelier ou au chantier. L'employé tape son code, qui se choisit dans sa fiche, et arrive dans son espace sans mot de passe. Il se déconnecte d'un bouton, ou tout seul après quelques minutes sans activité.",
    ask: { yes: "Oui", no: "Non", noNote: "Vous pourrez en ajouter un plus tard dans Paramètres › Projets › Horodateurs." },
    render: () => <TimeClocksCard />,
  },
  {
    key: "projets-types",
    group: "Projets",
    title: "Types de tâche",
    question: "Faites-vous des sortes de tâches qui reviennent souvent ?",
    explain:
      "Par exemple une inspection ou une installation. Donnez un type à vos tâches : vous pourrez ensuite ajouter des lignes automatiques pour ce type.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <NamedListCard list="types" />,
  },
  {
    key: "projets-priorites",
    group: "Projets",
    title: "Priorités des projets",
    question: "Les priorités Basse, Moyenne et Haute vous conviennent-elles ?",
    explain: "Chaque projet peut avoir une priorité. Ajoutez, renommez ou retirez celles que vous voulez.",
    ask: { yes: "Je les modifie", no: "Elles me conviennent" },
    render: () => <NamedListCard list="priorites" />,
  },
  {
    key: "projets-lignes-automatiques",
    group: "Projets",
    title: "Lignes automatiques",
    question: "Ajoutez-vous toujours la même ligne à vos projets ?",
    explain:
      "Par exemple des frais de déplacement à chaque nouveau projet, ou une heure de main-d'œuvre à chaque inspection. Choisissez quand la ligne est ajoutée, pour quelle catégorie de projet et dans quelle section du projet. Créez vos catégories ici : elles seront déjà là à votre premier projet.",
    ask: { yes: "Oui", no: "Non" },
    render: () => (
      <div className="space-y-4">
        <NamedListCard list="categories" />
        <AutoLinesCard />
      </div>
    ),
  },

  // ---- Emplois ----
  {
    key: "emplois-candidatures",
    group: "Emplois",
    title: "Offres d'emploi",
    question: "Allez-vous publier des offres d'emploi ?",
    explain:
      "Vos offres paraissent sur votre page publique et dans la recherche d'emploi de Vexta. Choisissez qui reçoit un courriel à chaque candidature : un ou plusieurs courriels, ou des employés. Chaque offre pourra nommer ses propres personnes.",
    ask: { yes: "Oui", no: "Non", noNote: "Vous pourrez en publier plus tard dans Ressources humaines › Offres d'emploi." },
    render: () => <JobApplicationRecipientsCard />,
  },

  // ---- Employés et rôles ----
  {
    key: "employes-conges",
    group: "Employés et rôles",
    title: "Demandes de congés",
    question: "Vos employés demandent-ils leurs congés dans Vexta ?",
    explain:
      "Si oui, ils font leurs demandes dans « Mes demandes de congés » et les personnes choisies reçoivent un courriel à chaque demande. Si non, cet onglet disparaît de leur menu.",
    render: () => <LeaveSettingsCard />,
  },
  {
    key: "employes-roles",
    group: "Employés et rôles",
    title: "Rôles",
    question: "Avez-vous besoin d'un rôle autre qu'administrateur, chargé de projet ou employé ?",
    explain:
      "Un rôle choisit les vues que ses employés voient dans le menu et, pour chacune, s'ils peuvent y créer, modifier ou supprimer. Les trois rôles par défaut ne se modifient pas. Donnez ensuite le rôle à vos employés dans leur fiche.",
    ask: { yes: "Oui", no: "Non", noNote: "Vous pourrez en créer plus tard dans Paramètres › Employés et rôles." },
    render: () => <RolesCard />,
  },

  // ---- Outils ----
  {
    key: "assistant-ia",
    group: "Outils",
    title: "Assistant IA",
    question: "Voulez-vous utiliser l'assistant IA ?",
    explain: "Branchez votre compte Claude ou ChatGPT : un assistant peut alors faire des tâches dans Vexta à votre place, comme préparer une soumission.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <AiAssistantCard />,
  },
  {
    key: "integrations",
    group: "Outils",
    title: "Autres logiciels",
    question: "Voulez-vous relier Vexta à d'autres logiciels ?",
    explain: "Pour les utilisateurs avancés : une clé permet à un agent IA ou à une automatisation de travailler dans Vexta. Si vous ne savez pas ce que c'est, répondez non.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <McpKeysCard />,
  },
  {
    key: "menu",
    group: "Outils",
    title: "Menu",
    question: "Voulez-vous cacher des onglets que votre entreprise n'utilise pas ?",
    explain: "Décochez les onglets et les sous-onglets dont vous n'avez pas besoin : ils disparaissent du menu pour tout le monde, ce qui le rend plus simple. Vous pourrez les remettre en tout temps dans Paramètres, section Menu.",
    ask: { yes: "Oui", no: "Non" },
    render: () => <MenuVisibilityCard />,
  },
];

/** The steps that apply given the answers so far. */
export function visibleSteps(answers: Record<string, GuideAnswer>, settings?: BillingSettings) {
  return guideSteps.filter((step) => (!step.when || step.when(answers)) && !step.skip?.(settings));
}
