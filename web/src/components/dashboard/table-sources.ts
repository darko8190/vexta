import { formatDateOnly } from "@/lib/dates";
import {
  candidateStatusLabels,
  clientStatusLabels,
  customerOrderStatusLabels,
  expenseStatusLabels,
  invoiceStatusLabels,
  paymentMethodLabels,
  projectStatusLabels,
  purchaseOrderStatusLabels,
  quoteStatusLabels,
} from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import {
  formatProjectNumber,
  type Candidate,
  type ClientRecord,
  type CustomerOrder,
  type Employee,
  type ExpenseList,
  type InvoiceRecord,
  type MyApplication,
  type MyInvoice,
  type MyOrder,
  type PagedResult,
  type PaymentList,
  type ProductRecord,
  type ProjectRecord,
  type PurchaseOrder,
  type QuoteRecord,
  type Supplier,
  type TeamList,
} from "@/lib/types";
import type { MyQuote } from "@/hooks/use-personal-profile";

/** One column of a « Tableau » widget. `value` is the text shown in the cell. */
export interface TableColumn<T> {
  key: string;
  label: string;
  value: (row: T) => string;
  align?: "right";
}

/**
 * A set of records a « Tableau » widget can list: where it reads them, how to pull the rows out
 * of the answer, which columns it offers, and where a row opens.
 */
export interface TableSource<T = unknown> {
  key: string;
  label: string;
  /** The screen with the whole list. */
  href: string;
  /** The endpoint, given how many rows to show. Lists that are not paged are cut in the browser. */
  path: (rows: number) => string;
  rows: (answer: unknown) => T[];
  columns: TableColumn<T>[];
  /** The columns shown until somebody picks their own. */
  defaults: string[];
  rowHref?: (row: T) => string;
}

function source<T>(definition: TableSource<T>): TableSource {
  return definition as unknown as TableSource;
}

const paged = (answer: unknown) => (answer as PagedResult<unknown>).items ?? [];
const list = (answer: unknown) => (Array.isArray(answer) ? answer : []);
const date = (value: string | null | undefined) => (value ? formatDateOnly(value) : "—");
const money = (value: number | null | undefined, currency?: string) =>
  value == null ? "—" : formatAmount(value, currency);

export const COMPANY_TABLES: TableSource[] = [
  source<InvoiceRecord>({
    key: "factures",
    label: "Factures",
    href: "/factures",
    path: (rows) => `invoices?page=1&pageSize=${rows}`,
    rows: paged as (answer: unknown) => InvoiceRecord[],
    columns: [
      { key: "numero", label: "Numéro", value: (r) => r.number },
      { key: "client", label: "Client", value: (r) => r.clientName },
      { key: "emise", label: "Émise le", value: (r) => date(r.issueDate) },
      { key: "echeance", label: "Échéance", value: (r) => date(r.dueDate) },
      { key: "total", label: "Total", value: (r) => money(r.total, r.currency), align: "right" },
      { key: "etat", label: "État", value: (r) => invoiceStatusLabels[r.status] },
    ],
    defaults: ["numero", "client", "echeance", "total", "etat"],
    rowHref: (r) => `/factures/${r.id}`,
  }),
  source<PaymentList["page"]["items"][number]>({
    key: "paiements",
    label: "Paiements",
    href: "/factures",
    path: (rows) => `paiements?page=1&pageSize=${rows}`,
    rows: (answer) => (answer as PaymentList).page?.items ?? [],
    columns: [
      { key: "date", label: "Date", value: (r) => date(r.date) },
      { key: "facture", label: "Facture", value: (r) => r.invoiceNumber },
      { key: "client", label: "Client", value: (r) => r.clientName },
      { key: "mode", label: "Mode", value: (r) => paymentMethodLabels[r.method] },
      { key: "reference", label: "Référence", value: (r) => r.reference ?? "—" },
      { key: "montant", label: "Montant", value: (r) => money(r.amount), align: "right" },
    ],
    defaults: ["date", "facture", "client", "montant"],
    rowHref: (r) => `/factures/${r.invoiceId}`,
  }),
  source<ClientRecord>({
    key: "clients",
    label: "Clients",
    href: "/clients",
    path: (rows) => `clients?page=1&pageSize=${rows}`,
    rows: paged as (answer: unknown) => ClientRecord[],
    columns: [
      { key: "nom", label: "Nom", value: (r) => r.name },
      { key: "courriel", label: "Courriel", value: (r) => r.email ?? "—" },
      { key: "telephone", label: "Téléphone", value: (r) => r.phone ?? "—" },
      { key: "statut", label: "Statut", value: (r) => clientStatusLabels[r.status] },
      { key: "solde", label: "Solde", value: (r) => money(r.accountBalance), align: "right" },
    ],
    defaults: ["nom", "telephone", "solde"],
    rowHref: (r) => `/clients/${r.id}`,
  }),
  source<ProjectRecord>({
    key: "projets",
    label: "Projets",
    href: "/projets",
    path: (rows) => `projects?page=1&pageSize=${rows}`,
    rows: paged as (answer: unknown) => ProjectRecord[],
    columns: [
      { key: "numero", label: "Numéro", value: (r) => formatProjectNumber(r.number) },
      { key: "client", label: "Client", value: (r) => r.clientName },
      { key: "description", label: "Description", value: (r) => r.description ?? "—" },
      { key: "debut", label: "Début", value: (r) => date(r.startDate) },
      { key: "fin", label: "Fin", value: (r) => date(r.endDate) },
      { key: "budget", label: "Budget", value: (r) => money(r.budget), align: "right" },
      { key: "statut", label: "Statut", value: (r) => projectStatusLabels[r.status] },
    ],
    defaults: ["numero", "client", "statut"],
    rowHref: (r) => `/projets/${r.id}`,
  }),
  source<QuoteRecord>({
    key: "soumissions",
    label: "Soumissions",
    href: "/soumissions",
    path: (rows) => `soumissions?page=1&pageSize=${rows}`,
    rows: paged as (answer: unknown) => QuoteRecord[],
    columns: [
      { key: "numero", label: "Numéro", value: (r) => String(r.number) },
      { key: "client", label: "Client", value: (r) => r.clientName },
      { key: "description", label: "Description", value: (r) => r.description ?? "—" },
      { key: "emise", label: "Émise le", value: (r) => date(r.issuedOn) },
      { key: "valide", label: "Valide jusqu'au", value: (r) => date(r.validUntil) },
      { key: "statut", label: "Statut", value: (r) => quoteStatusLabels[r.status] },
    ],
    defaults: ["numero", "client", "statut"],
    rowHref: (r) => `/soumissions/${r.id}`,
  }),
  source<ProductRecord>({
    key: "produits",
    label: "Produits",
    href: "/inventaire",
    path: (rows) => `products?page=1&pageSize=${rows}`,
    rows: paged as (answer: unknown) => ProductRecord[],
    columns: [
      { key: "code", label: "Code", value: (r) => r.code ?? String(r.number) },
      { key: "titre", label: "Produit", value: (r) => r.title },
      { key: "categorie", label: "Catégorie", value: (r) => r.categoryName ?? "—" },
      { key: "en-main", label: "En main", value: (r) => (r.tracksInventory ? String(r.quantityOnHand) : "—"), align: "right" },
      { key: "disponible", label: "Disponible", value: (r) => (r.tracksInventory ? String(r.quantityAvailable) : "—"), align: "right" },
      { key: "prix", label: "Prix", value: (r) => money(r.sellingPrice), align: "right" },
    ],
    defaults: ["titre", "disponible", "prix"],
    rowHref: (r) => `/inventaire?produit=${r.id}`,
  }),
  source<Employee>({
    key: "employes",
    label: "Employés",
    href: "/ressources-humaines/employes",
    path: () => "employees",
    rows: (answer) => (answer as TeamList).employees ?? [],
    columns: [
      { key: "nom", label: "Nom", value: (r) => `${r.firstName} ${r.lastName}`.trim() },
      { key: "poste", label: "Poste", value: (r) => r.jobTitle ?? "—" },
      { key: "courriel", label: "Courriel", value: (r) => r.email },
      { key: "telephone", label: "Téléphone", value: (r) => r.phone ?? "—" },
      { key: "actif", label: "Actif", value: (r) => (r.isActive ? "Oui" : "Non") },
    ],
    defaults: ["nom", "poste", "telephone"],
  }),
  source<Supplier>({
    key: "fournisseurs",
    label: "Fournisseurs",
    href: "/achats",
    path: () => "fournisseurs",
    rows: list as (answer: unknown) => Supplier[],
    columns: [
      { key: "nom", label: "Nom", value: (r) => r.name },
      { key: "contact", label: "Contact", value: (r) => r.contactName ?? "—" },
      { key: "telephone", label: "Téléphone", value: (r) => r.phone ?? "—" },
      { key: "ville", label: "Ville", value: (r) => r.city ?? "—" },
      { key: "commandes", label: "Commandes ouvertes", value: (r) => String(r.openOrderCount), align: "right" },
    ],
    defaults: ["nom", "contact", "telephone"],
  }),
  source<PurchaseOrder>({
    key: "bons-de-commande",
    label: "Bons de commande",
    href: "/achats",
    path: (rows) => `commandes?page=1&pageSize=${rows}`,
    rows: paged as (answer: unknown) => PurchaseOrder[],
    columns: [
      { key: "numero", label: "Numéro", value: (r) => String(r.number) },
      { key: "fournisseur", label: "Fournisseur", value: (r) => r.supplierName },
      { key: "commande", label: "Commandé le", value: (r) => date(r.orderedOn) },
      { key: "attendu", label: "Attendu le", value: (r) => date(r.expectedOn) },
      { key: "total", label: "Total", value: (r) => money(r.total), align: "right" },
      { key: "statut", label: "Statut", value: (r) => purchaseOrderStatusLabels[r.status] },
    ],
    defaults: ["numero", "fournisseur", "total", "statut"],
  }),
  source<ExpenseList["page"]["items"][number]>({
    key: "depenses",
    label: "Dépenses",
    href: "/achats",
    path: (rows) => `depenses?page=1&pageSize=${rows}`,
    rows: (answer) => (answer as ExpenseList).page?.items ?? [],
    columns: [
      { key: "date", label: "Date", value: (r) => date(r.spentOn) },
      { key: "nom", label: "Dépense", value: (r) => r.name },
      { key: "type", label: "Type", value: (r) => r.expenseTypeName },
      { key: "projet", label: "Projet", value: (r) => formatProjectNumber(r.projectNumber) },
      { key: "cout", label: "Coût", value: (r) => money(r.cost), align: "right" },
      { key: "statut", label: "Statut", value: (r) => expenseStatusLabels[r.status] },
    ],
    defaults: ["date", "nom", "projet", "cout"],
    rowHref: (r) => `/projets/${r.projectId}`,
  }),
  source<CustomerOrder>({
    key: "commandes-en-ligne",
    label: "Commandes en ligne",
    href: "/commandes",
    path: () => "commandes-en-ligne",
    rows: list as (answer: unknown) => CustomerOrder[],
    columns: [
      { key: "numero", label: "Numéro", value: (r) => r.number },
      { key: "client", label: "Client", value: (r) => r.clientName },
      { key: "date", label: "Date", value: (r) => date(r.createdAt.slice(0, 10)) },
      { key: "total", label: "Total", value: (r) => money(r.total, r.currency), align: "right" },
      { key: "statut", label: "Statut", value: (r) => customerOrderStatusLabels[r.status] },
    ],
    defaults: ["numero", "client", "total", "statut"],
  }),
  source<Candidate>({
    key: "candidats",
    label: "Candidatures",
    href: "/ressources-humaines",
    path: () => "candidats",
    rows: list as (answer: unknown) => Candidate[],
    columns: [
      { key: "nom", label: "Nom", value: (r) => `${r.firstName} ${r.lastName}`.trim() },
      { key: "poste", label: "Poste", value: (r) => r.jobPostingTitle ?? r.desiredJobTitle ?? "—" },
      { key: "date", label: "Reçue le", value: (r) => date(r.appliedOn) },
      { key: "statut", label: "Statut", value: (r) => candidateStatusLabels[r.status] },
    ],
    defaults: ["nom", "poste", "statut"],
  }),
];

export const PERSONAL_TABLES: TableSource[] = [
  source<MyInvoice>({
    key: "mes-factures",
    label: "Mes factures",
    href: "/mes-factures",
    path: () => "mon-espace/factures",
    rows: list as (answer: unknown) => MyInvoice[],
    columns: [
      { key: "numero", label: "Numéro", value: (r) => r.number },
      { key: "entreprise", label: "Entreprise", value: (r) => r.companyName },
      { key: "echeance", label: "Échéance", value: (r) => date(r.dueDate) },
      { key: "total", label: "Total", value: (r) => money(r.total, r.currency), align: "right" },
      { key: "solde", label: "À payer", value: (r) => money(r.outstanding, r.currency), align: "right" },
      { key: "etat", label: "État", value: (r) => invoiceStatusLabels[r.status] },
    ],
    defaults: ["numero", "entreprise", "solde"],
    rowHref: (r) => `/mes-factures/${r.id}`,
  }),
  source<MyOrder>({
    key: "mes-commandes",
    label: "Mes commandes",
    href: "/mes-commandes",
    path: () => "mon-espace/commandes",
    rows: list as (answer: unknown) => MyOrder[],
    columns: [
      { key: "numero", label: "Numéro", value: (r) => r.number },
      { key: "entreprise", label: "Entreprise", value: (r) => r.companyName },
      { key: "date", label: "Date", value: (r) => date(r.createdAt.slice(0, 10)) },
      { key: "total", label: "Total", value: (r) => money(r.total, r.currency), align: "right" },
      { key: "statut", label: "Statut", value: (r) => customerOrderStatusLabels[r.status] },
    ],
    defaults: ["numero", "entreprise", "total", "statut"],
  }),
  source<MyQuote>({
    key: "mes-soumissions",
    label: "Mes soumissions",
    href: "/mes-soumissions",
    path: () => "mon-espace/soumissions",
    rows: list as (answer: unknown) => MyQuote[],
    columns: [
      { key: "soumission", label: "Soumission", value: (r) => r.label },
      { key: "entreprise", label: "Entreprise", value: (r) => r.companyName },
      { key: "valide", label: "Valide jusqu'au", value: (r) => date(r.validUntil) },
      { key: "total", label: "Total", value: (r) => money(r.total, r.currency), align: "right" },
      { key: "statut", label: "Statut", value: (r) => quoteStatusLabels[r.status] },
    ],
    defaults: ["soumission", "entreprise", "statut"],
  }),
  source<MyApplication>({
    key: "mes-candidatures",
    label: "Mes candidatures",
    href: "/mes-emplois",
    path: () => "mon-profil/candidatures",
    rows: list as (answer: unknown) => MyApplication[],
    columns: [
      { key: "poste", label: "Poste", value: (r) => r.jobTitle },
      { key: "entreprise", label: "Entreprise", value: (r) => r.companyName },
      { key: "date", label: "Envoyée le", value: (r) => date(r.appliedOn) },
      { key: "statut", label: "Statut", value: (r) => candidateStatusLabels[r.status] },
    ],
    defaults: ["poste", "entreprise", "statut"],
  }),
];
