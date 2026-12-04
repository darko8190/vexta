/**
 * The terms of use a company accepts to use Vexta.
 *
 * TERMS_VERSION must equal TermsOfService.CurrentVersion in the API (Domain/TermsAcceptance.cs).
 * Change both together whenever the text changes in substance: every company is then asked to
 * accept the new version before going on, and the old acceptances stay on record.
 *
 * Every change to the application is checked against these terms: a new feature that handles
 * money, prices, personal information, third parties or messages sent on a company's behalf may
 * need a section here.
 */
export const TERMS_VERSION = "2026-12-03.2";

export const TERMS_UPDATED = "3 décembre 2026";

export interface TermsSection {
  title: string;
  paragraphs: string[];
}

export const termsSections: TermsSection[] = [
  {
    title: "1. Objet et acceptation",
    paragraphs: [
      "Les présentes conditions d'utilisation (les « Conditions ») régissent l'accès à la plateforme Vexta et son utilisation, incluant le site Web, l'application, les applications mobiles, l'API et tous les services connexes (collectivement, le « Service »), offerts par l'exploitant de Vexta (« Vexta », « nous »).",
      "En cochant la case d'acceptation, en créant une entreprise ou en utilisant le Service, la personne qui accepte déclare avoir l'autorité de lier l'entreprise qu'elle représente (le « Client », « vous »), et le Client accepte d'être lié par les Conditions. Si vous n'acceptez pas les Conditions, vous ne devez pas utiliser le Service.",
      "Le Service est destiné aux entreprises et aux travailleurs autonomes, pour leurs activités commerciales. Il n'est pas offert à titre de bien de consommation au Client.",
    ],
  },
  {
    title: "2. Définitions",
    paragraphs: [
      "« Utilisateur » : toute personne à qui le Client donne accès au Service, notamment ses administrateurs, employés, sous-traitants et comptables.",
      "« Données du Client » : toute information saisie, téléversée, importée ou générée dans le Service par le Client ou ses Utilisateurs, incluant les renseignements sur ses clients, fournisseurs, employés, candidats, produits, prix, soumissions, factures, paiements, feuilles de temps et documents.",
      "« Clients finaux » : les clients, prospects, fournisseurs, partenaires et autres tiers avec qui le Client fait affaire au moyen du Service, incluant ceux qui consultent sa page publique, remplissent ses formulaires, consultent un catalogue ou passent une commande.",
    ],
  },
  {
    title: "3. Comptes et sécurité",
    paragraphs: [
      "Le Client fournit des renseignements exacts et à jour lors de l'inscription et les maintient à jour.",
      "Le Client est seul responsable de la confidentialité des identifiants de ses Utilisateurs, des accès qu'il accorde, des rôles qu'il attribue et de toutes les actions faites avec ses comptes, autorisées ou non. Il retire sans délai l'accès d'une personne qui ne doit plus l'avoir.",
      "Le Client est seul responsable des horodateurs qu'il installe et des codes qu'il attribue à ses employés : de la garde des appareils, de la confidentialité des codes, du délai de déconnexion choisi et de toutes les actions faites dans une session ouverte sur un horodateur. Il est aussi responsable de l'exactitude des heures enregistrées.",
      "Le Client avise Vexta sans délai de toute utilisation non autorisée ou de tout incident de sécurité dont il a connaissance.",
    ],
  },
  {
    title: "4. Abonnement, essai et paiement",
    paragraphs: [
      "L'accès au Service est offert selon le forfait choisi. Une période d'essai peut être offerte; à sa fin, le Service peut être restreint tant qu'un abonnement payant n'est pas actif.",
      "Les frais sont payables d'avance, selon la périodicité du forfait, par le mode de paiement enregistré. Les taxes applicables s'ajoutent. L'abonnement se renouvelle automatiquement jusqu'à son annulation.",
      "Sauf exigence contraire de la loi, les montants payés ne sont pas remboursables, incluant pour une période partiellement utilisée, une fonction non utilisée ou une annulation en cours de période.",
      "Vexta peut modifier ses prix et ses forfaits; un changement de prix s'applique à compter de la période suivante après un avis raisonnable. Un défaut de paiement peut entraîner la suspension de l'accès.",
    ],
  },
  {
    title: "5. Données du Client",
    paragraphs: [
      "Le Client demeure propriétaire de ses Données. Il accorde à Vexta une licence non exclusive, mondiale et gratuite d'héberger, copier, traiter, transmettre et afficher les Données du Client dans la seule mesure nécessaire pour fournir, sécuriser, soutenir et améliorer le Service.",
      "Le Client est seul responsable de l'exactitude, de la qualité, de la légalité et de la mise à jour de ses Données, ainsi que des droits et des consentements nécessaires pour les saisir et les utiliser dans le Service.",
      "Le Client est responsable de conserver ses propres copies de ses Données importantes, notamment au moyen des exportations offertes. Vexta prend des mesures raisonnables de sauvegarde, mais ne garantit pas qu'aucune donnée ne sera jamais perdue, altérée ou indisponible.",
    ],
  },
  {
    title: "6. Prix, calculs et documents : responsabilité du Client",
    paragraphs: [
      "Vexta est un outil. Vexta ne fixe, ne recommande, ne vérifie et ne garantit aucun prix, coût, marge, rabais, taux horaire, classement salarial, salaire, taux de taxe, frais, quantité, inventaire, montant ou total.",
      "Les calculs automatiques du Service (notamment prix de vente à partir d'un coût et d'une marge, rabais et prix négociés par client, catalogues, taxes, totaux de soumission, de facture et de commande, frais automatiques, main-d'œuvre, heures, poinçons, banques d'heures, états de compte, soldes, rapports et niveaux d'inventaire) sont fournis à titre d'aide seulement. Ils dépendent des paramètres et des Données saisis par le Client et peuvent comporter des erreurs, des arrondis ou des résultats inattendus.",
      "Le Client doit vérifier chaque prix, montant, taxe et document avant de l'envoyer, de le facturer, de le percevoir, de le payer ou de s'y fier. Toute soumission, facture, commande, catalogue, état de compte ou autre document produit avec le Service est le document du Client, émis sous sa seule responsabilité.",
      "Vexta n'est pas responsable d'un prix erroné, d'une erreur de calcul, d'une taxe mal appliquée ou omise, d'un montant facturé en trop ou en moins, d'une vente à perte, d'un manque à gagner, ni des réclamations d'un Client final ou d'une autorité qui en découlent.",
    ],
  },
  {
    title: "7. Aucun conseil professionnel",
    paragraphs: [
      "Le Service, ses textes d'aide, ses valeurs par défaut, ses gabarits, ses guides et ses assistants ne constituent pas un conseil comptable, fiscal, juridique, financier, en ressources humaines, en relations de travail, en santé et sécurité ou en construction. Le Client consulte ses propres professionnels pour ses décisions.",
    ],
  },
  {
    title: "8. Obligations légales du Client",
    paragraphs: [
      "Le Client est seul responsable de respecter les lois qui s'appliquent à ses activités et à son utilisation du Service, notamment en matière de taxes (TPS, TVQ et autres), de facturation, de tenue de livres, de protection du consommateur, de normes du travail, de paie et de retenues, d'industrie de la construction (incluant la CCQ et la RBQ), de santé et sécurité, de licences et permis, de protection des renseignements personnels (incluant la Loi 25 au Québec et la LPRPDE) et de messages électroniques commerciaux (incluant la Loi canadienne anti-pourriel).",
      "Les courriels, rappels, soumissions, factures, formulaires et autres messages envoyés par le Service au nom du Client sont envoyés par le Client. Il s'assure d'avoir le droit de les envoyer à leurs destinataires et du contenu de ces messages.",
    ],
  },
  {
    title: "9. Relations avec les Clients finaux et entre entreprises",
    paragraphs: [
      "Vexta n'est pas partie aux contrats, ventes, commandes, soumissions, travaux, garanties ou ententes de prix entre le Client et ses Clients finaux, ni entre entreprises utilisant le Service. Vexta n'agit pas comme vendeur, acheteur, mandataire, courtier, fiduciaire ni garant.",
      "Le Client est seul responsable des produits et des services qu'il offre, de leur prix, de leur disponibilité, de leur ramassage, livraison ou expédition (y compris les frais de transport, les délais, les pertes et les dommages en transit), de leur qualité, de ses catalogues et prix négociés, de sa page publique, de ses formulaires et du traitement des commandes, des demandes et des plaintes. Tout litige entre le Client et un Client final ou une autre entreprise se règle entre eux, sans recours contre Vexta.",
      "Les renseignements affichés au sujet d'autres entreprises (notamment répertoire, liens de fournisseurs, catalogues et prix) proviennent de ces entreprises; Vexta n'en garantit ni l'exactitude ni la disponibilité.",
      "Les personnes qui ont un compte Vexta peuvent publier sur la page publique du Client des avis sur ses produits (une note, un commentaire et des photos), affichés avec leur prénom et l'initiale de leur nom. Ces avis expriment l'opinion de leurs auteurs, et non celle de Vexta ni du Client. Le Client ne peut ni les modifier ni les retirer lui-même; Vexta peut retirer un avis qui contrevient aux Conditions ou à la loi, notamment sur signalement.",
    ],
  },
  {
    title: "10. Paiements en ligne et services de tiers",
    paragraphs: [
      "Les paiements en ligne sont traités par des fournisseurs tiers (notamment Stripe et PayPal) selon leurs propres conditions, que le Client doit accepter auprès d'eux. Vexta ne détient pas les fonds et n'est pas responsable des frais, retenues, délais de versement, refus, fraudes, rétrofacturations, remboursements ou interruptions de ces fournisseurs.",
      "Le Service s'appuie sur d'autres fournisseurs tiers (notamment l'hébergement, le stockage de fichiers, l'envoi de courriels, la connexion par Google ou Microsoft et les fonctions d'intelligence artificielle). Vexta n'est pas responsable de leurs pannes, de leurs changements ou de leurs politiques.",
      "Une personne qui connecte son agenda Google ou Outlook autorise Vexta à y ajouter, modifier et retirer les quarts de travail inscrits à son horaire dans le Service. Vexta conserve de façon chiffrée l'autorisation nécessaire, ne lit pas les autres événements de l'agenda et retire les quarts qu'il a ajoutés quand l'agenda est déconnecté. Un agenda peut être en retard sur le Service; l'horaire qui fait foi est celui du Service.",
    ],
  },
  {
    title: "11. Fonctions automatisées et intelligence artificielle",
    paragraphs: [
      "Certaines fonctions (notamment l'assistant, la lecture de reçus, les suggestions et les textes générés) utilisent des traitements automatisés ou de l'intelligence artificielle. Leurs résultats peuvent être inexacts, incomplets ou inappropriés. Le Client les vérifie avant de s'y fier ou de les transmettre, et en demeure responsable.",
      "Le Client peut connecter au Service un assistant ou un système externe (par exemple Claude ou ChatGPT), au moyen d'une clé MCP ou d'une connexion avec son compte. Cet assistant agit au nom de l'Utilisateur qui a donné l'accès, avec ses droits; les données qu'il consulte sont alors traitées par son fournisseur, selon les conditions de ce dernier. Le Client est responsable des actions faites par cet assistant et retire l'accès lorsqu'il ne doit plus l'avoir.",
    ],
  },
  {
    title: "12. Renseignements personnels",
    paragraphs: [
      "À l'égard des renseignements personnels contenus dans les Données du Client (notamment ceux de ses clients, employés et candidats), le Client est la personne responsable au sens des lois applicables, et Vexta les traite pour son compte afin de fournir le Service.",
      "Le Client s'assure d'avoir informé les personnes concernées et obtenu les consentements requis, de limiter la collecte au nécessaire, de répondre aux demandes d'accès et de rectification et de respecter les délais de conservation qui s'appliquent à lui.",
      "Vexta prend des mesures de sécurité raisonnables. En cas d'incident de confidentialité touchant les Données du Client, Vexta en avise le Client dans un délai raisonnable; le Client demeure responsable des avis qu'il doit lui-même donner aux personnes concernées et aux autorités.",
    ],
  },
  {
    title: "13. Utilisation acceptable",
    paragraphs: [
      "Le Client et ses Utilisateurs ne doivent pas : utiliser le Service à des fins illégales, frauduleuses ou trompeuses; envoyer des pourriels ou des messages non sollicités; téléverser du contenu illicite, diffamatoire, contrefait, malveillant ou portant atteinte aux droits d'autrui; tenter d'accéder aux données d'une autre entreprise ou de contourner les mesures de sécurité; surcharger, perturber, copier, revendre ou désassembler le Service; ni l'utiliser pour développer un produit concurrent.",
    ],
  },
  {
    title: "14. Disponibilité et évolution du Service",
    paragraphs: [
      "Vexta vise une bonne disponibilité, sans la garantir. Le Service peut être interrompu pour de l'entretien, des mises à jour, des pannes ou des causes indépendantes de sa volonté.",
      "Vexta peut ajouter, modifier ou retirer des fonctions en tout temps. Une fonction offerte en essai, en aperçu ou gratuitement peut être retirée sans préavis.",
    ],
  },
  {
    title: "15. Exclusion de garanties",
    paragraphs: [
      "Dans toute la mesure permise par la loi, le Service est fourni « tel quel » et « selon sa disponibilité », sans garantie d'aucune sorte, expresse ou implicite, incluant toute garantie de qualité marchande, d'adaptation à un usage particulier, d'exactitude, d'absence d'erreurs, de sécurité ou de fonctionnement ininterrompu.",
    ],
  },
  {
    title: "16. Limitation de responsabilité",
    paragraphs: [
      "Dans toute la mesure permise par la loi, Vexta, ses dirigeants, employés, fournisseurs et partenaires ne sont pas responsables des dommages indirects, accessoires, spéciaux, consécutifs, punitifs ou exemplaires, ni des pertes de profits, de revenus, de clientèle, de contrats, de données, d'occasions d'affaires ou d'économies prévues, ni des coûts de remplacement, découlant du Service ou s'y rapportant, même s'ils ont été avisés de leur possibilité.",
      "Dans toute la mesure permise par la loi, la responsabilité totale de Vexta pour toute réclamation découlant du Service ou des Conditions ne peut excéder le montant que le Client a payé à Vexta pour le Service au cours des douze (12) mois précédant le fait générateur de la réclamation.",
      "Ces limites ne s'appliquent pas à un préjudice causé par une faute intentionnelle ou une faute lourde, ni à un préjudice corporel ou moral, dans la mesure où la loi l'interdit.",
    ],
  },
  {
    title: "17. Indemnisation",
    paragraphs: [
      "Le Client s'engage à défendre, indemniser et tenir Vexta indemne de toute réclamation, poursuite, amende, pénalité, perte, dommage et frais (incluant les honoraires raisonnables d'avocats) découlant de ses Données, de ses produits et services, de ses prix et documents, de ses relations avec ses Clients finaux, employés ou autres entreprises, de son utilisation du Service ou de celle de ses Utilisateurs, ou d'un manquement aux Conditions ou à la loi.",
    ],
  },
  {
    title: "18. Suspension, résiliation et fin du Service",
    paragraphs: [
      "Le Client peut annuler son abonnement en tout temps; l'annulation prend effet à la fin de la période payée.",
      "Vexta peut suspendre ou résilier l'accès du Client, en tout ou en partie, en cas de défaut de paiement, de manquement aux Conditions, d'utilisation qui met en danger le Service, d'autres clients ou des tiers, ou si la loi l'exige.",
      "À la fin du Service, le Client dispose d'une période raisonnable pour exporter ses Données, après quoi elles peuvent être supprimées, sous réserve des obligations légales de conservation. Les sections 5 à 12 et 15 à 22 survivent à la fin des Conditions.",
    ],
  },
  {
    title: "19. Propriété intellectuelle",
    paragraphs: [
      "Le Service, son logiciel, son contenu, ses marques et sa présentation appartiennent à Vexta ou à ses concédants. Les Conditions n'accordent au Client qu'un droit d'utilisation limité, non exclusif, non transférable et révocable pendant la durée de l'abonnement.",
      "Les suggestions et commentaires transmis à Vexta peuvent être utilisés librement, sans obligation envers le Client.",
    ],
  },
  {
    title: "20. Modifications des Conditions",
    paragraphs: [
      "Vexta peut modifier les Conditions. La nouvelle version est présentée dans l'application et un administrateur du Client doit l'accepter pour continuer d'utiliser le Service. À défaut d'acceptation, le Client doit cesser d'utiliser le Service et peut annuler son abonnement.",
    ],
  },
  {
    title: "21. Force majeure",
    paragraphs: [
      "Vexta n'est pas responsable d'un retard ou d'un défaut d'exécution causé par un événement hors de son contrôle raisonnable, notamment une panne d'un fournisseur, d'Internet ou d'électricité, une cyberattaque, une catastrophe, une épidémie, un conflit de travail ou une décision gouvernementale.",
    ],
  },
  {
    title: "22. Droit applicable et dispositions générales",
    paragraphs: [
      "Les Conditions sont régies par les lois de la province de Québec et les lois fédérales du Canada qui s'y appliquent. Tout litige relève des tribunaux compétents de la province de Québec.",
      "Les Conditions constituent l'entente complète entre le Client et Vexta concernant le Service. Si une disposition est jugée invalide, les autres demeurent en vigueur. Le fait de ne pas exercer un droit ne constitue pas une renonciation. Le Client ne peut céder les Conditions sans l'accord de Vexta. Les avis peuvent être donnés par courriel ou dans l'application.",
      "Les parties ont voulu que les Conditions soient rédigées en français.",
    ],
  },
  {
    title: "23. Nous joindre",
    paragraphs: [
      "Pour toute question sur les Conditions, écrivez-nous au moyen du bouton de signalement de l'application ou à l'adresse indiquée sur le site de Vexta.",
    ],
  },
];
