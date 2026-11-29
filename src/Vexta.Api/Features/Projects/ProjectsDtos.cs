using Vexta.Api.Domain;

namespace Vexta.Api.Features.Projects;

/// <summary>An address as a project shows it: enough to recognise, not the whole record.</summary>
public record ProjectAddressDto(Guid Id, string Line1, string? Line2, string City, string? Province, string PostalCode);

public record ProjectDto(
    Guid Id,
    /// <summary>Sequential within the tenant. Shown as P-0001.</summary>
    int Number,
    Guid ClientId,
    string ClientName,
    string? PoNumber,
    string? Description,
    ProjectStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    decimal? Budget,
    /// <summary>No tax on this job. Defaulted from the client, then owned by the project.</summary>
    bool IsTaxExempt,
    /// <summary>The margin applied to catalogue lines on this job, if one was chosen.</summary>
    Guid? PricePolicyId,
    string? PricePolicyName,
    /// <summary>
    /// The client's asset the work is on — the car, the building, the furnace. Carried as the
    /// id and the one line that names it, so a list never has to resolve it.
    /// </summary>
    Guid? ClientAssetId,
    string? ClientAssetLabel,
    ProjectAddressDto? ClientAddress,
    bool SameAddressAsClient,
    /// <summary>Null when the work happens at the billing address — see SameAddressAsClient.</summary>
    ProjectAddressDto? SiteAddress,
    int InvoiceCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    /// <summary>How the company files this job, with the names so a list never resolves them.</summary>
    Guid? CategoryId = null,
    string? CategoryName = null,
    Guid? SubCategoryId = null,
    string? SubCategoryName = null,
    /// <summary>The pay classification the hours on this job are counted under.</summary>
    Guid? WageClassificationId = null,
    string? WageClassificationName = null,
    /// <summary>The client's person for this job, and who its invoices go to.</summary>
    Guid? ContactId = null,
    string? ContactName = null,
    Guid? BillingContactId = null,
    string? BillingContactName = null,
    /// <summary>Null on a one-off job. See Project.RecurrenceEvery.</summary>
    int? RecurrenceEvery = null,
    RecurrenceUnit RecurrenceUnit = RecurrenceUnit.Mois,
    DateOnly? RecurrenceNextDate = null,
    DateOnly? RecurrenceEndDate = null,
    Guid? RecurringFromId = null,
    /// <summary>How pressing the job is, from the company's list.</summary>
    Guid? PriorityId = null,
    string? PriorityName = null,
    /// <summary>The employee in charge of the job.</summary>
    Guid? ResponsibleEmployeeId = null,
    string? ResponsibleName = null,
    decimal? EstimatedHours = null);

public record UpsertProjectRequest(
    Guid ClientId,
    string? PoNumber,
    string? Description,
    ProjectStatus Status,
    DateOnly? StartDate,
    DateOnly? EndDate,
    decimal? Budget,
    /// <summary>Null means "take the client's answer", which is what a new project does.</summary>
    bool? IsTaxExempt,
    /// <summary>Null leaves the company's default policy to answer for this job.</summary>
    Guid? PricePolicyId,
    Guid? ClientAddressId,
    bool SameAddressAsClient,
    /// <summary>Ignored when SameAddressAsClient is true.</summary>
    Guid? SiteAddressId,
    /// <summary>Which of the client's assets this job is on. Has to be one of theirs.</summary>
    Guid? ClientAssetId = null,
    Guid? CategoryId = null,
    /// <summary>Has to sit under CategoryId; ignored without one.</summary>
    Guid? SubCategoryId = null,
    Guid? WageClassificationId = null,
    /// <summary>Both have to be contacts of ClientId.</summary>
    Guid? ContactId = null,
    Guid? BillingContactId = null,
    /// <summary>Null or 0 makes it a one-off job.</summary>
    int? RecurrenceEvery = null,
    RecurrenceUnit RecurrenceUnit = RecurrenceUnit.Mois,
    DateOnly? RecurrenceEndDate = null,
    /// <summary>On creation only: the project template whose lines the new job starts with.</summary>
    Guid? TemplateId = null,
    Guid? PriorityId = null,
    Guid? ResponsibleEmployeeId = null,
    decimal? EstimatedHours = null,
    /// <summary>On creation only: the job's tasks, each with the one person it goes to.</summary>
    IReadOnlyList<NewProjectTaskLine>? Tasks = null,
    /// <summary>The form already shows the template's tasks in Tasks: they are not added twice.</summary>
    bool TemplateTasksIncluded = false);

/// <summary>A task typed in the new project form: what to do, and who does it.</summary>
public record NewProjectTaskLine(string Description, Guid? EmployeeId, decimal? EstimatedHours = null);

// ---- What the project's own page needs beyond the record itself ----

/// <summary>
/// How many rows sit behind each of the project's sections, so the navigation can say so before
/// anything is opened. Every section is counted in one round trip rather than one request per
/// badge: six requests to draw a menu is six chances to show a half-filled one.
/// </summary>
public record ProjectSectionCountsDto(
    /// <summary>Only the work still open. A finished task is no longer something to do.</summary>
    int OpenTasks,
    int Materials,
    int Equipment,
    int Assemblies,
    int Timesheets,
    int Expenses,
    int ExtraCharges,
    /// <summary>Files and written notes together: they share one section, so they share a badge.</summary>
    int DocumentsAndNotes,
    int Invoices,
    /// <summary>1 when the job came from a quote.</summary>
    int Quotes = 0,
    /// <summary>
    /// Lines an employee added by hand that carry no price: typed rather than picked from the
    /// list, so nobody priced them. A red dot for the office until someone does.
    /// </summary>
    int MaterialsToReview = 0,
    int EquipmentToReview = 0,
    /// <summary>Punches that come to nothing: no hours, or no hourly rate to bill them at.</summary>
    int TimesheetsToReview = 0);

/// <summary>
/// One line of the project's cost table: what the category cost the company, what the client is
/// billed for it, and the difference. The profit is computed here rather than in the browser so
/// the printed figure and the displayed one are the same arithmetic.
/// </summary>
public record ProjectCostLineDto(string Key, string Label, decimal Cost, decimal Revenue)
{
    public decimal Profit => Revenue - Cost;
}

/// <summary>
/// The project's money, as the Détails section shows it. Taxes are named rather than numbered
/// so the table reads TPS / TVQ for a Québec company and keeps whatever the settings say for
/// anyone else; an exempt project returns them at zero with the reason attached.
/// </summary>
public record ProjectCostTableDto(
    IReadOnlyList<ProjectCostLineDto> Lines,
    decimal TotalCost,
    decimal Subtotal,
    decimal Profit,
    string Tax1Label,
    decimal Tax1,
    string Tax2Label,
    decimal Tax2,
    decimal Total,
    bool IsTaxExempt,
    // Billing against the job: what its invoices add up to (cancelled ones aside), what is left
    // to bill against the total above, what came in on them, and what is still owed.
    decimal? Invoiced = null,
    decimal? RemainingToInvoice = null,
    decimal? Paid = null,
    decimal? RemainingToPay = null,
    /// <summary>The rate every labour entry shares, or null when they differ.</summary>
    decimal? LabourRate = null,
    decimal LabourHours = 0m);

public record ProjectSummaryDto(
    ProjectSectionCountsDto Counts, ProjectCostTableDto Costs, Guid? QuoteId = null, string? QuoteLabel = null);
