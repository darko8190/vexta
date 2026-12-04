using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Features.Tenants;

namespace Vexta.Api.Features.Company;

/// <param name="CompanyName">The company's name, typed by hand: the confirmation.</param>
public record ResetDataRequest(string? CompanyName);

/// <summary>
/// « Supprimer les données » (Paramètres › Entreprise) : starts the company over without
/// setting it up again. What it did goes — projects, quotes, invoices and their payments, time,
/// expenses, orders, purchases, schedules, form answers, what was sent. What it set up stays —
/// every setting, the employees and their teams, the catalogue, the templates and forms
/// (default ones included), and the clients.
///
/// The owner only, after typing the company's name. One transaction: everything listed goes or
/// nothing does. Nothing goes to the corbeille, and there is no undo.
/// </summary>
[ApiController]
[Route("api/company")]
[StaffOnly]
[Authorize(Roles = Roles.Owner)]
public class DataResetController(VextaDbContext db, ICurrentUserService currentUser, ILogger<DataResetController> logger) : ControllerBase
{
    /// <summary>
    /// The tables of the company's activity. A child with its own TenantId is listed with its
    /// parent, so the rows of a parent already in the corbeille go too; those without one
    /// (invoice lines) follow their parent's cascade.
    ///
    /// Kept on purpose, being part of the clients, the catalogue or the employees: client
    /// equipment and its maintenance, product stock movements and reviews, employee files,
    /// wages and documents, job postings and candidates.
    /// </summary>
    private static readonly string[] ActivityTables =
    [
        // Projects and what was posted against them.
        "Projects", "ProjectTasks", "ProjectAssignments", "ProjectMaterials", "ProjectEquipment",
        "ProjectAssemblies", "ProjectExpenses", "ProjectExpensePhotos", "ProjectExtraCharges",
        "ProjectDocuments", "ProjectNotes",
        // Time: hours, punches, the schedule, the bank of hours, leave.
        "TimesheetEntries", "WorkDays", "ScheduleShifts", "HourBankEntries", "LeaveRequests",
        // Quotes.
        "Quotes", "QuoteLines", "QuoteDocuments", "QuoteNotes",
        // Invoices and the money on them.
        "Invoices", "InvoicePayments", "InvoiceRefunds", "InvoiceCredits", "RecurringInvoices",
        "ClientAccountEntries",
        // Online orders, purchasing.
        "CustomerOrders", "CustomerOrderLines", "PurchaseOrders", "PurchaseOrderLines",
        "GoodsReceipts", "GoodsReceiptLines", "SupplierInvoices", "ReceiptScans",
        // Form answers (the forms themselves stay), and the history of what was sent.
        "FormSubmissions", "FormAnswers", "SendLogs",
    ];

    [HttpPost("supprimer-donnees")]
    public async Task<IActionResult> Reset(ResetDataRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        var name = await db.Tenants.IgnoreQueryFilters()
            .Where(t => t.Id == tenantId)
            .Select(t => t.Name)
            .FirstOrDefaultAsync(ct);
        if (name is null) return NotFound();

        if (!string.Equals(request.CompanyName?.Trim(), name.Trim(), StringComparison.CurrentCultureIgnoreCase))
            return BadRequest(new { message = $"Tapez le nom de l'entreprise, « {name} », pour confirmer." });

        // Through the execution strategy, as the tenant delete does: the provider retries on a
        // transient failure and refuses a transaction it did not open itself.
        var strategy = db.Database.CreateExecutionStrategy();
        try
        {
            await strategy.ExecuteAsync(async () =>
            {
                await using var transaction = await db.Database.BeginTransactionAsync(ct);
                await TenantEraser.ClearTablesAsync(db, tenantId, ActivityTables, ct);
                await transaction.CommitAsync(ct);
            });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { message = ex.Message });
        }

        logger.LogWarning("Company {TenantId} data reset by user {UserId}", tenantId, currentUser.UserId);
        return NoContent();
    }
}
