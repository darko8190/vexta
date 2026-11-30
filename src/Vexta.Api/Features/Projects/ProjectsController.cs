using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Auth;
using Vexta.Api.Domain;
using Vexta.Api.Features.Invoices;

namespace Vexta.Api.Features.Projects;

[ApiController]
[Route("api/projects")]
// Client is in the list because a customer reads their own projects and invoices here; the
// query filter is what confines them to their own, and [StaffOnly] on every write is what
// stops them changing anything.
[Authorize(Roles = Roles.StaffAndClients)]
[RequireActiveSubscription]
public class ProjectsController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<ProjectDto>>> List(
        [FromQuery] PagingQuery query, [FromQuery] Guid? clientId, [FromQuery] ProjectStatus? status,
        [FromQuery] Guid? clientAssetId)
    {
        var projects = db.Projects.AsNoTracking().AsQueryable();

        if (clientId is not null) projects = projects.Where(p => p.ClientId == clientId);
        if (status is not null) projects = projects.Where(p => p.Status == status);
        // The jobs done on one car or one building, for that asset's own file.
        if (clientAssetId is not null) projects = projects.Where(p => p.ClientAssetId == clientAssetId);

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            // A project has no name to search, so what is left is who it is for, the client's
            // own PO, and its number — typed either as 12 or as P-0012, which is how it is read
            // off a document.
            var search = query.Search.Trim();

            // ILike, not Contains: Contains becomes a case-sensitive LIKE on Postgres, and
            // nobody searches in the case the record was typed in.
            var pattern = $"%{search}%";
            var digits = new string(search.Where(char.IsDigit).ToArray());
            var number = int.TryParse(digits, out var parsed) ? parsed : (int?)null;

            projects = projects.Where(p =>
                EF.Functions.ILike(p.Client!.Name, pattern)
                || (p.PoNumber != null && EF.Functions.ILike(p.PoNumber, pattern))
                || (number != null && p.Number == number));
        }

        var filter = new ListFilter(Request.Query);
        projects = ApplyColumnFilters(projects, filter);

        var totalCount = await projects.CountAsync();

        var items = await filter.Sort(projects, new Dictionary<string, System.Linq.Expressions.LambdaExpression>
            {
                ["numero"] = ListFilter.By<Project, int>(p => p.Number),
                ["client"] = ListFilter.By<Project, string>(p => p.Client!.Name),
                ["description"] = ListFilter.By<Project, string?>(p => p.Description),
                ["statut"] = ListFilter.By<Project, ProjectStatus>(p => p.Status),
                ["debut"] = ListFilter.By<Project, DateOnly?>(p => p.StartDate),
                ["fin"] = ListFilter.By<Project, DateOnly?>(p => p.EndDate),
                ["budget"] = ListFilter.By<Project, decimal?>(p => p.Budget),
                ["po"] = ListFilter.By<Project, string?>(p => p.PoNumber),
            }, ListFilter.By<Project, int>(p => p.Number))
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .Select(ToDto())
            .ToListAsync();

        return Ok(new PagedResult<ProjectDto> { Items = items, Page = query.Page, PageSize = query.PageSize, TotalCount = totalCount });
    }

    /// <summary>Projects per state, for the pills above the list. Same scoping as the list.</summary>
    [HttpGet("statuts")]
    public async Task<ActionResult<List<StatusCountDto>>> StatusCounts(CancellationToken ct) =>
        Ok((await db.Projects.AsNoTracking().GroupBy(p => p.Status)
                .Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct))
            .OrderBy(g => g.Key).Select(g => new StatusCountDto(g.Key.ToString(), g.Count)).ToList());

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ProjectDto>> Get(Guid id)
    {
        var project = await GetDtoAsync(id);
        return project is null ? NotFound() : Ok(project);
    }

    /// <summary>
    /// What the project's own page needs around the record: how many rows sit in each section,
    /// and the money. One request, because both are drawn at once and a page that fills in six
    /// badges one at a time reads as broken.
    /// </summary>
    // StaffOnly, unlike the record itself: what a job cost the company and what it makes on it
    // is not the customer's to read, and this is the one endpoint that says both.
    [HttpGet("{id:guid}/summary")]
    [StaffOnly]
    public async Task<ActionResult<ProjectSummaryDto>> Summary(Guid id)
    {
        var project = await db.Projects.AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => new
            {
                p.Id,
                p.IsTaxExempt,
                Invoices = p.Invoices.Count,
                Expenses = p.Expenses.Count,
                Materials = p.Materials.Count,
                Equipment = p.EquipmentUsed.Count,
                Timesheets = p.Timesheets.Count,
                Documents = p.Documents.Count,
                Notes = p.Notes.Count,
                // Open only. A badge counting finished tasks would keep growing on a job that
                // has nothing left to do, which is the opposite of what it is there to say.
                OpenTasks = p.Tasks.Count(t => t.Status != ProjectTaskStatus.Terminee)
            })
            .FirstOrDefaultAsync();

        if (project is null) return NotFound();

        var expenses = await db.ProjectExpenses.AsNoTracking()
            .Where(x => x.ProjectId == id)
            .Select(x => new { x.Cost, x.SellingPrice })
            .ToListAsync();

        var extraCharges = await db.ProjectExtraCharges.AsNoTracking()
            .Where(x => x.ProjectId == id)
            .Select(x => new { x.Cost, x.SellingPrice })
            .ToListAsync();

        // An assembly's materials are on the job for what they are; their money is the assembly's.
        var materials = await db.ProjectMaterials.AsNoTracking()
            .Where(m => m.ProjectId == id && m.ProjectAssemblyId == null)
            .Select(m => new { m.Quantity, m.PurchasePrice, m.UnitPrice })
            .ToListAsync();

        var equipment = await db.ProjectEquipment.AsNoTracking()
            .Where(x => x.ProjectId == id)
            .Select(x => new { x.Quantity, x.CostRate, x.SellingRate })
            .ToListAsync();

        var assemblies = await db.ProjectAssemblies.AsNoTracking()
            .Where(x => x.ProjectId == id)
            .Select(x => new { x.Quantity, x.UnitCost, x.UnitPrice })
            .ToListAsync();

        var labour = await db.TimesheetEntries.AsNoTracking()
            .Where(t => t.ProjectId == id)
            .Select(t => new { t.Hours, t.HourlyRate, t.EmployeeId })
            .ToListAsync();

        var rateSettings = await db.BillingSettings.AsNoTracking()
            .Where(b => b.TenantId == currentUser.TenantId)
            .Select(b => b.DefaultHourlyRate)
            .FirstOrDefaultAsync();
        var noRate = rateSettings is null or 0m;
        var materialsToReview = await db.ProjectMaterials.CountAsync(m =>
            m.ProjectId == id && m.ProductId == null && m.ProjectAssemblyId == null && m.UnitPrice == 0);
        var equipmentToReview = await db.ProjectEquipment.CountAsync(x =>
            x.ProjectId == id && x.EquipmentId == null && (x.SellingRate == null || x.SellingRate == 0));
        var timesheetsToReview = await db.TimesheetEntries.CountAsync(t => t.ProjectId == id
            && ((noRate && t.HourlyRate == null) || t.HourlyRate == 0 || (t.Hours <= 0 && t.PunchState == PunchState.Aucun)));

        var quote = await db.Quotes.AsNoTracking()
            .Where(q => q.ProjectId == id)
            .Select(q => new { q.Id, q.Number, q.Revision })
            .FirstOrDefaultAsync();

        // The sections that have no records of their own yet count zero rather than being left
        // out: the badge is what will show them filling up, and a section that appears only
        // once it has content is a section nobody discovers.
        var counts = new ProjectSectionCountsDto(
            OpenTasks: project.OpenTasks,
            Materials: project.Materials,
            Equipment: project.Equipment,
            Assemblies: assemblies.Count,
            Timesheets: project.Timesheets,
            Expenses: project.Expenses,
            ExtraCharges: extraCharges.Count,
            DocumentsAndNotes: project.Documents + project.Notes,
            Invoices: project.Invoices,
            Quotes: quote is null ? 0 : 1,
            MaterialsToReview: materialsToReview,
            EquipmentToReview: equipmentToReview,
            TimesheetsToReview: timesheetsToReview);

        var settings = await db.BillingSettings.AsNoTracking()
            .FirstOrDefaultAsync(b => b.TenantId == currentUser.TenantId);

        // Hours are revenue at the rate charged, and cost at the cost rate the company gave.
        var defaultRate = settings?.DefaultHourlyRate ?? 0m;
        var labourRevenue = labour.Sum(t => t.Hours * (t.HourlyRate ?? defaultRate));
        // The rate shown beside the labour line: the one every entry shares, the company's when
        // there are none, and null when the entries disagree.
        var rates = labour.Select(t => t.HourlyRate ?? defaultRate).Distinct().ToList();
        decimal? labourRate = rates.Count == 0 ? defaultRate : rates.Count == 1 ? rates[0] : null;

        // The cost of an hour: the employee's classification step when the company prices that
        // way, else the company's cost rate. Nothing set leaves the cost at zero, as before.
        var defaultCost = settings?.DefaultHourlyCost ?? 0m;
        var stepCosts = settings?.HourlyRateMode == HourlyRateMode.Classement
            ? await LabourRates.ClassificationCostsAsync(db,
                labour.Where(t => t.EmployeeId != null).Select(t => t.EmployeeId!.Value).Distinct().ToList(),
                BusinessDay.Today, HttpContext.RequestAborted)
            : [];
        var labourCost = labour.Sum(t =>
            t.Hours * (t.EmployeeId is { } employeeId && stepCosts.TryGetValue(employeeId, out var cost) ? cost : defaultCost));

        var lines = new List<ProjectCostLineDto>
        {
            new("materiaux", "Matériaux",
                materials.Sum(m => m.Quantity * (m.PurchasePrice ?? 0m)),
                materials.Sum(m => m.Quantity * m.UnitPrice)),
            new("equipements", "Équipements",
                equipment.Sum(x => x.Quantity * (x.CostRate ?? 0m)),
                equipment.Sum(x => x.Quantity * (x.SellingRate ?? 0m))),
            new("assemblages", "Assemblages",
                assemblies.Sum(x => x.Quantity * x.UnitCost),
                assemblies.Sum(x => x.Quantity * x.UnitPrice)),
            new("feuilles-de-temps", "Main-d'œuvre", labourCost, labourRevenue),
            new("depenses", "Dépenses",
                expenses.Sum(x => x.Cost ?? 0m),
                expenses.Sum(x => x.SellingPrice ?? 0m)),
            new("frais-supplementaires", "Frais supplémentaires",
                extraCharges.Sum(x => x.Cost ?? 0m),
                extraCharges.Sum(x => x.SellingPrice ?? 0m))
        };

        var totalCost = Round(lines.Sum(l => l.Cost));
        var subtotal = Round(lines.Sum(l => l.Revenue));

        // Zero on an exempt project, and the rates are still named: the table has to show that
        // no tax was charged on purpose, not that the settings are missing.
        var gstRate = project.IsTaxExempt ? 0m : settings?.GstRate ?? 0m;
        var qstRate = project.IsTaxExempt ? 0m : settings?.QstRate ?? 0m;

        var tax1 = Round(subtotal * gstRate / 100m);
        var tax2 = Round(subtotal * qstRate / 100m);

        // What has been billed and settled on this job. Cancelled invoices do not count: they
        // were undone. Drafts do: the project is billed the moment its invoice is generated.
        var invoices = await db.Invoices.AsNoTracking()
            .Where(i => i.ProjectId == id && i.Status != InvoiceStatus.Annulee)
            .Include(i => i.Lines)
            .ToListAsync();
        var invoiceIds = invoices.Select(i => i.Id).ToList();
        var invoiced = Round(invoices.Sum(i => InvoiceTotals.For(i.Lines, settings, i.IsTaxExempt).Total));
        var paidRows = await db.InvoicePayments.AsNoTracking()
            .Where(p => invoiceIds.Contains(p.InvoiceId))
            .SumAsync(p => (decimal?)p.Amount) ?? 0m;
        var refunded = await db.InvoiceRefunds.AsNoTracking()
            .Where(r => invoiceIds.Contains(r.InvoiceId))
            .SumAsync(r => (decimal?)r.Amount) ?? 0m;
        var credited = await db.InvoiceCredits.AsNoTracking()
            .Where(c => invoiceIds.Contains(c.InvoiceId))
            .SumAsync(c => (decimal?)c.Amount) ?? 0m;
        var paid = InvoiceSettlement.Net(paidRows, refunded);
        var projectTotal = Round(subtotal + tax1 + tax2);

        var costs = new ProjectCostTableDto(
            lines,
            totalCost,
            subtotal,
            Round(subtotal - totalCost),
            TaxLabel("TPS", settings?.GstRate ?? 0m),
            tax1,
            TaxLabel("TVQ", settings?.QstRate ?? 0m),
            tax2,
            projectTotal,
            project.IsTaxExempt,
            invoiced,
            Math.Max(0m, Round(projectTotal - invoiced)),
            Round(paid),
            Math.Max(0m, Round(invoiced - credited - paid)),
            labourRate,
            labour.Sum(t => t.Hours));

        // The crew sees how much there is of each thing, never what it is worth.
        if (currentUser.Role == UserRole.TenantUser)
            costs = new ProjectCostTableDto([], 0m, 0m, 0m, "", 0m, "", 0m, 0m, project.IsTaxExempt);

        return Ok(new ProjectSummaryDto(counts, costs, quote?.Id,
            quote is null ? null : quote.Revision > 1 ? $"S-{quote.Number:0000} rév. {quote.Revision}" : $"S-{quote.Number:0000}"));
    }

    private static string TaxLabel(string name, decimal rate) =>
        $"{name} ({rate.ToString("0.###", Formats.Quebec)} %)";

    private static decimal Round(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);

    // Reading is open to the customer this record belongs to — the query filter already
    // narrows it to theirs. Writing is not: a client does not raise their own invoice, and
    // "they can only see their own" is not the same promise as "they can change it".
    [Authorize(Roles = Roles.Managers)]
    [HttpPost]
    [StaffOnly]
    [RequireBusinessTenant]
    public async Task<ActionResult<ProjectDto>> Create(UpsertProjectRequest request)
    {
        var client = await db.Clients.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == request.ClientId);
        if (client is null) return BadRequest(new { message = "Client introuvable." });

        // A barred client gets no new work. Checked at creation only: a job already under way
        // when the decision was taken still has to be finished and billed, and freezing it
        // would punish the company rather than the client.
        if (client.WorkRefusal() is { } refusal) return BadRequest(new { message = refusal });

        if (await InvalidAddressesAsync(request) is { } addressError) return BadRequest(new { message = addressError });
        if (await InvalidAssetAsync(request) is { } assetError) return BadRequest(new { message = assetError });
        if (await InvalidFilingAsync(request) is { } filingError) return BadRequest(new { message = filingError });
        if (await InvalidContactsAsync(request) is { } contactError) return BadRequest(new { message = contactError });
        if (ProjectRecurrence.Problem(request) is { } recurrenceError) return BadRequest(new { message = recurrenceError });

        var tenantId = currentUser.TenantId!.Value;
        var project = new Project
        {
            TenantId = tenantId,
            Number = await NextNumberAsync(tenantId),
            ClientId = request.ClientId,
            PoNumber = Clean(request.PoNumber),
            Description = request.Description,
            Status = request.Status,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            Budget = request.Budget,
            // The client's answer is the starting point, not the rule: a tax-exempt client can
            // still have a job that does not qualify, so the project owns the flag from here on.
            IsTaxExempt = request.IsTaxExempt ?? client.IsTaxExempt,
            PricePolicyId = request.PricePolicyId,
            ClientAssetId = request.ClientAssetId
        };

        ApplyFiling(project, request);
        ApplyContacts(project, request);
        ProjectRecurrence.Apply(project, request, BusinessDay.Today);

        ApplyAddresses(project, request);
        if (request.TemplateId is { } templateId
            && await ProjectTemplatesController.ApplyAsync(db, project, templateId, HttpContext.RequestAborted,
                skipTasks: request.TemplateTasksIncluded) is { } templateError)
            return BadRequest(new { message = templateError });
        db.Projects.Add(project);
        if (await AddTasksAsync(project, request.Tasks, HttpContext.RequestAborted) is { } taskError)
            return BadRequest(new { message = taskError });
        await ProjectAutomation.AddLinesAsync(db, tenantId, project.Id, AutoLineEvent.ProjetCree, null, null, HttpContext.RequestAborted);
        await db.SaveChangesAsync();

        var dto = await GetDtoAsync(project.Id);
        return CreatedAtAction(nameof(Get), new { id = project.Id }, dto);
    }

    [Authorize(Roles = Roles.Managers)]
    [HttpPut("{id:guid}")]
    [StaffOnly]
    public async Task<ActionResult<ProjectDto>> Update(Guid id, UpsertProjectRequest request)
    {
        var project = await db.Projects.FirstOrDefaultAsync(p => p.Id == id);
        if (project is null) return NotFound();

        // A billed job is frozen on money. A typo in the description or a late PO number can
        // still be fixed; the budget, the tax answer and the price policy cannot, because those
        // are the figures the invoice in the client's hands was built from.
        if (ProjectLock.IsBilled(project.Status) && ChangesAmounts(project, request))
        {
            return BadRequest(new { message = ProjectLock.Problem(project.Status) });
        }

        if (await InvalidAddressesAsync(request) is { } addressError) return BadRequest(new { message = addressError });
        if (await InvalidAssetAsync(request) is { } assetError) return BadRequest(new { message = assetError });
        if (await InvalidFilingAsync(request) is { } filingError) return BadRequest(new { message = filingError });
        if (await InvalidContactsAsync(request) is { } contactError) return BadRequest(new { message = contactError });
        if (ProjectRecurrence.Problem(request) is { } recurrenceError) return BadRequest(new { message = recurrenceError });

        project.ClientId = request.ClientId;
        project.ClientAssetId = request.ClientAssetId;
        project.PoNumber = Clean(request.PoNumber);
        project.Description = request.Description;
        project.Status = request.Status;
        project.StartDate = request.StartDate;
        project.EndDate = request.EndDate;
        project.Budget = request.Budget;
        project.IsTaxExempt = request.IsTaxExempt ?? project.IsTaxExempt;
        project.PricePolicyId = request.PricePolicyId;
        project.UpdatedAt = DateTimeOffset.UtcNow;

        ApplyAddresses(project, request);
        ApplyFiling(project, request);
        ApplyContacts(project, request);
        ProjectRecurrence.Apply(project, request, BusinessDay.Today);

        await db.SaveChangesAsync();
        return Ok(await GetDtoAsync(id));
    }

    /// <summary>
    /// A new project made from this one: the client, the information, the filing, the
    /// settings and the tasks, under a new number and back to « À faire ». Nothing that was
    /// attached to the job comes along -- equipment, hours, products, expenses, charges,
    /// documents, notes, invoices: those happened on the first job, not on this one.
    /// </summary>
    [Authorize(Roles = Roles.Managers)]
    [HttpPost("{id:guid}/dupliquer")]
    [StaffOnly]
    public async Task<ActionResult<ProjectDto>> Duplicate(Guid id, CancellationToken ct)
    {
        var source = await db.Projects.AsNoTracking()
            .Include(p => p.Tasks).ThenInclude(t => t.Assignees)
            .FirstOrDefaultAsync(p => p.Id == id, ct);
        if (source is null) return NotFound();

        var client = await db.Clients.AsNoTracking().FirstOrDefaultAsync(c => c.Id == source.ClientId, ct);
        if (client?.WorkRefusal() is { } refusal) return BadRequest(new { message = refusal });

        var tenantId = currentUser.TenantId!.Value;
        var copy = new Project
        {
            TenantId = tenantId,
            Number = await NextNumberAsync(tenantId),
            ClientId = source.ClientId,
            PoNumber = source.PoNumber,
            Description = source.Description,
            Status = ProjectStatus.AFaire,
            StartDate = source.StartDate,
            EndDate = source.EndDate,
            Budget = source.Budget,
            EstimatedHours = source.EstimatedHours,
            IsTaxExempt = source.IsTaxExempt,
            PricePolicyId = source.PricePolicyId,
            ClientAssetId = source.ClientAssetId,
            ClientAddressId = source.ClientAddressId,
            SameAddressAsClient = source.SameAddressAsClient,
            SiteAddressId = source.SiteAddressId,
            PriorityId = source.PriorityId,
            ResponsibleEmployeeId = source.ResponsibleEmployeeId,
            CategoryId = source.CategoryId,
            SubCategoryId = source.SubCategoryId,
            WageClassificationId = source.WageClassificationId,
            ContactId = source.ContactId,
            BillingContactId = source.BillingContactId
        };
        db.Projects.Add(copy);

        // The people are attached through the tracked set, not the untracked copies read above.
        var assigneeIds = source.Tasks.SelectMany(t => t.Assignees.Select(a => a.Id)).Distinct().ToList();
        var assignees = await db.Employees.Where(e => assigneeIds.Contains(e.Id)).ToListAsync(ct);

        foreach (var task in source.Tasks.OrderBy(t => t.SortOrder))
        {
            var ids = task.Assignees.Select(a => a.Id).ToHashSet();
            db.ProjectTasks.Add(new ProjectTask
            {
                TenantId = tenantId,
                ProjectId = copy.Id,
                ClientId = task.ClientId,
                Title = task.Title,
                Description = task.Description,
                TaskTypeId = task.TaskTypeId,
                Priority = task.Priority,
                StartDate = task.StartDate,
                DueDate = task.DueDate,
                EstimatedHours = task.EstimatedHours,
                AssignedTeamId = task.AssignedTeamId,
                Assignees = assignees.Where(e => ids.Contains(e.Id)).ToList(),
                SortOrder = task.SortOrder
            });
        }

        await db.SaveChangesAsync(ct);
        return Ok(await GetDtoAsync(copy.Id));
    }

    [Authorize(Roles = Roles.Managers)]
    [HttpDelete("{id:guid}")]
    [StaffOnly]
    public async Task<IActionResult> Delete(Guid id)
    {
        var project = await db.Projects.FirstOrDefaultAsync(p => p.Id == id);
        if (project is null) return NotFound();

        // Deleting a billed job would leave its invoice pointing at nothing, and that invoice
        // is the one document the client has.
        if (ProjectLock.Problem(project.Status) is { } locked) return BadRequest(new { message = locked });

        db.Projects.Remove(project);
        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>
    /// True when the request would move one of the figures a sent invoice was built from.
    ///
    /// Compared field by field rather than trusted from a flag, because the browser posts the
    /// whole record on every save: a form that only moved the status still sends the other
    /// fifteen fields, and refusing that save would lock the office out of reopening the job.
    ///
    /// The dates, the description, the PO number and the addresses are deliberately absent —
    /// none of them changes a total, and a billed job still gets corrected. The client is here
    /// all the same: a job that has been billed cannot change whose bill it is.
    /// </summary>
    private static bool ChangesAmounts(Project project, UpsertProjectRequest request) =>
        project.ClientId != request.ClientId
        || project.Budget != request.Budget
        || project.IsTaxExempt != (request.IsTaxExempt ?? project.IsTaxExempt)
        || project.PricePolicyId != request.PricePolicyId;

    /// <summary>The table's column filters, by the screen's column names.</summary>
    private static IQueryable<Project> ApplyColumnFilters(IQueryable<Project> projects, ListFilter f)
    {
        if (f.Min("numero") is { } numberMin) projects = projects.Where(p => p.Number >= numberMin);
        if (f.Max("numero") is { } numberMax) projects = projects.Where(p => p.Number <= numberMax);
        if (f.Ids("client") is { Count: > 0 } clients) projects = projects.Where(p => clients.Contains(p.ClientId));
        if (f.Contains("description") is { } description)
            projects = projects.Where(p => p.Description != null && EF.Functions.ILike(p.Description, description));
        if (f.Enums<ProjectStatus>("statut") is { Count: > 0 } statuses) projects = projects.Where(p => statuses.Contains(p.Status));
        if (f.From("debut") is { } startFrom) projects = projects.Where(p => p.StartDate >= startFrom);
        if (f.To("debut") is { } startTo) projects = projects.Where(p => p.StartDate <= startTo);
        if (f.From("fin") is { } endFrom) projects = projects.Where(p => p.EndDate >= endFrom);
        if (f.To("fin") is { } endTo) projects = projects.Where(p => p.EndDate <= endTo);
        if (f.Min("budget") is { } budgetMin) projects = projects.Where(p => p.Budget >= budgetMin);
        if (f.Max("budget") is { } budgetMax) projects = projects.Where(p => p.Budget <= budgetMax);
        if (f.Contains("po") is { } po) projects = projects.Where(p => p.PoNumber != null && EF.Functions.ILike(p.PoNumber, po));
        if (f.Ids("categorie") is { Count: > 0 } categories)
            projects = projects.Where(p => p.CategoryId != null && categories.Contains(p.CategoryId.Value));
        if (f.Contains("actif") is { } asset)
            projects = projects.Where(p => p.ClientAsset != null && EF.Functions.ILike(p.ClientAsset.Label, asset));
        return projects;
    }

    /// <summary>
    /// Max + 1, not count + 1: deleting a project must not hand its number to the next one.
    /// The unique index is what makes a simultaneous creation fail rather than collide silently.
    /// </summary>
    private async Task<int> NextNumberAsync(Guid tenantId)
    {
        var highest = await db.Projects.IgnoreQueryFilters()
            .Where(p => p.TenantId == tenantId)
            .MaxAsync(p => (int?)p.Number) ?? 0;

        return highest + 1;
    }

    /// <summary>
    /// Both addresses have to belong to the client being billed. Checked rather than trusted:
    /// the ids come from the browser, and one pointing at another client's address would print
    /// that client's street on this one's invoice.
    /// </summary>
    private async Task<string?> InvalidAddressesAsync(UpsertProjectRequest request)
    {
        foreach (var addressId in new[] { request.ClientAddressId, request.SameAddressAsClient ? null : request.SiteAddressId })
        {
            if (addressId is not { } id) continue;
            if (!await db.Addresses.AnyAsync(a => a.Id == id && a.ClientId == request.ClientId))
            {
                return "Cette adresse n'appartient pas à ce client.";
            }
        }

        return null;
    }

    /// <summary>
    /// The asset has to be one of this client's own, for the same reason the addresses do: the
    /// id comes from the browser, and one pointing at another client's car would put somebody
    /// else's vehicle on this job's paperwork.
    /// </summary>
    private async Task<string?> InvalidAssetAsync(UpsertProjectRequest request)
    {
        if (request.ClientAssetId is not { } id) return null;

        return await db.ClientAssets.AnyAsync(a => a.Id == id && a.ClientId == request.ClientId)
            ? null
            : "Cet actif n'appartient pas à ce client.";
    }

    /// <summary>
    /// The category, the sub-category and the classification have to be this company's own,
    /// and the sub-category has to sit under the category. Checked rather than trusted: the
    /// ids come from the browser. The query filters scope each lookup to the company.
    /// </summary>
    private async Task<string?> InvalidFilingAsync(UpsertProjectRequest request)
    {
        if (request.CategoryId is { } categoryId
            && !await db.ProjectCategories.AnyAsync(c => c.Id == categoryId))
        {
            return "Cette catégorie n'existe plus.";
        }

        if (request.CategoryId is not null && request.SubCategoryId is { } subCategoryId
            && !await db.ProjectSubCategories.AnyAsync(s => s.Id == subCategoryId && s.CategoryId == request.CategoryId))
        {
            return "Cette sous-catégorie n'appartient pas à la catégorie choisie.";
        }

        if (request.WageClassificationId is { } classificationId
            && !await db.WageClassifications.AnyAsync(c => c.Id == classificationId))
        {
            return "Ce classement n'existe plus.";
        }

        if (request.PriorityId is { } priorityId && !await db.ProjectPriorities.AnyAsync(p => p.Id == priorityId))
        {
            return "Cette priorité n'existe plus.";
        }

        if (request.ResponsibleEmployeeId is { } responsibleId && !await db.Employees.AnyAsync(e => e.Id == responsibleId))
        {
            return "Cet employé n'existe plus.";
        }

        return null;
    }

    /// <summary>
    /// Both contacts have to be the client's own, checked rather than trusted: a contact of
    /// another client would put a stranger on this job's paperwork.
    /// </summary>
    private async Task<string?> InvalidContactsAsync(UpsertProjectRequest request)
    {
        foreach (var contactId in new[] { request.ContactId, request.BillingContactId })
        {
            if (contactId is not { } id) continue;
            if (!await db.ClientContacts.AnyAsync(c => c.Id == id && c.ClientId == request.ClientId))
            {
                return "Ce contact n'appartient pas à ce client.";
            }
        }

        return null;
    }

    private static void ApplyContacts(Project project, UpsertProjectRequest request)
    {
        project.ContactId = request.ContactId;
        project.BillingContactId = request.BillingContactId;
    }

    /// <summary>
    /// The tasks typed in the new project form. Each one goes to its person, and that person is
    /// put on the job's assignments once, so the project shows up in their list.
    /// </summary>
    private async Task<string?> AddTasksAsync(Project project, IReadOnlyList<NewProjectTaskLine>? lines, CancellationToken ct)
    {
        var tasks = (lines ?? []).Where(l => !string.IsNullOrWhiteSpace(l.Description)).ToList();
        if (tasks.Count == 0) return null;

        var employeeIds = tasks.Where(t => t.EmployeeId != null).Select(t => t.EmployeeId!.Value).Distinct().ToList();
        var employees = await db.Employees.Where(e => employeeIds.Contains(e.Id)).ToListAsync(ct);
        if (employees.Count != employeeIds.Count) return "Un des employés choisis est introuvable.";

        // After whatever the template brought in.
        var order = project.Tasks.Count == 0 ? 0 : project.Tasks.Max(t => t.SortOrder) + 1;
        foreach (var line in tasks)
        {
            var text = line.Description.Trim();
            var task = new ProjectTask
            {
                TenantId = project.TenantId,
                ProjectId = project.Id,
                Title = text.Length > 200 ? text[..200] : text,
                Description = text.Length > 200 ? text : null,
                EstimatedHours = line.EstimatedHours is > 0 ? line.EstimatedHours : null,
                SortOrder = order++
            };
            if (line.EmployeeId is { } employeeId) task.Assignees.Add(employees.First(e => e.Id == employeeId));
            project.Tasks.Add(task);
        }

        foreach (var employee in employees)
        {
            db.ProjectAssignments.Add(new ProjectAssignment
            {
                TenantId = project.TenantId,
                ProjectId = project.Id,
                EmployeeId = employee.Id
            });
        }

        return null;
    }

    /// <summary>A sub-category without its category is dropped rather than kept dangling.</summary>
    private static void ApplyFiling(Project project, UpsertProjectRequest request)
    {
        project.PriorityId = request.PriorityId;
        project.ResponsibleEmployeeId = request.ResponsibleEmployeeId;
        project.CategoryId = request.CategoryId;
        project.SubCategoryId = request.CategoryId is null ? null : request.SubCategoryId;
        project.WageClassificationId = request.WageClassificationId;
        project.EstimatedHours = request.EstimatedHours is > 0 ? request.EstimatedHours : null;
    }

    /// <summary>
    /// When the site is the billing address, the site address is cleared rather than copied.
    /// A copy would go stale the moment the client's address changes, and nothing would say so.
    /// </summary>
    private static void ApplyAddresses(Project project, UpsertProjectRequest request)
    {
        project.ClientAddressId = request.ClientAddressId;
        project.SameAddressAsClient = request.SameAddressAsClient;
        project.SiteAddressId = request.SameAddressAsClient ? null : request.SiteAddressId;
    }

    private static string? Clean(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private Task<ProjectDto?> GetDtoAsync(Guid id) =>
        db.Projects.AsNoTracking().Where(p => p.Id == id).Select(ToDto()).FirstOrDefaultAsync();

    private static System.Linq.Expressions.Expression<Func<Project, ProjectDto>> ToDto() => p => new ProjectDto(
        p.Id,
        p.Number,
        p.ClientId,
        p.Client!.Name,
        p.PoNumber,
        p.Description,
        p.Status,
        p.StartDate,
        p.EndDate,
        p.Budget,
        p.IsTaxExempt,
        p.PricePolicyId,
        p.PricePolicy!.Name,
        p.ClientAssetId,
        p.ClientAsset == null ? null : p.ClientAsset.Label,
        p.ClientAddress == null
            ? null
            : new ProjectAddressDto(p.ClientAddress.Id, p.ClientAddress.Line1, p.ClientAddress.Line2,
                p.ClientAddress.City, p.ClientAddress.Province, p.ClientAddress.PostalCode),
        p.SameAddressAsClient,
        p.SiteAddress == null
            ? null
            : new ProjectAddressDto(p.SiteAddress.Id, p.SiteAddress.Line1, p.SiteAddress.Line2,
                p.SiteAddress.City, p.SiteAddress.Province, p.SiteAddress.PostalCode),
        p.Invoices.Count,
        p.CreatedAt,
        p.UpdatedAt,
        p.CategoryId,
        p.Category == null ? null : p.Category.Name,
        p.SubCategoryId,
        p.SubCategory == null ? null : p.SubCategory.Name,
        p.WageClassificationId,
        p.WageClassification == null ? null : p.WageClassification.Name,
        p.ContactId,
        p.Contact == null ? null : (p.Contact.FirstName + " " + p.Contact.LastName).Trim(),
        p.BillingContactId,
        p.BillingContact == null ? null : (p.BillingContact.FirstName + " " + p.BillingContact.LastName).Trim(),
        p.RecurrenceEvery,
        p.RecurrenceUnit,
        p.RecurrenceNextDate,
        p.RecurrenceEndDate,
        p.RecurringFromId,
        p.PriorityId,
        p.Priority == null ? null : p.Priority.Name,
        p.ResponsibleEmployeeId,
        p.ResponsibleEmployee == null ? null : (p.ResponsibleEmployee.FirstName + " " + p.ResponsibleEmployee.LastName).Trim(),
        p.EstimatedHours);
}
