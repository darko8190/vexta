using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Auth;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Projects;

/// <summary>
/// The materials posted against one project.
///
/// Staff only, including for reading: a material line carries what the company paid for the
/// plywood and the margin it adds, and a customer with access to their own project has no
/// business seeing either. That is the same promise as the expenses, and a different one from
/// the project record, which they do read.
/// </summary>
[ApiController]
[Route("api/projects/{projectId:guid}/materials")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class ProjectMaterialsController(VextaDbContext db, ICurrentUserService currentUser, IR2StorageService storage) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<ProjectMaterialDto>>> List(Guid projectId, CancellationToken ct)
    {
        if (!await db.Projects.AnyAsync(p => p.Id == projectId, ct)) return NotFound();

        var items = await db.ProjectMaterials.AsNoTracking()
            .Where(m => m.ProjectId == projectId)
            .OrderBy(m => m.SortOrder)
            // Tie-broken by creation: two rows can share a rank after an import, and a table
            // that reorders itself between two renders is a table nobody can type into.
            .ThenBy(m => m.CreatedAt)
            .Select(ToDto())
            .ToListAsync(ct);

        // The crew records what went in; what it cost and sells for is the office's.
        if (currentUser.Role == UserRole.TenantUser)
            items = items.ConvertAll(m => m with { PurchasePrice = null, MarginPercent = null, UnitPrice = 0m });

        // The picture of what went in, so the crew recognises the line on a phone.
        var images = await Products.ProductImageLinks.ForAsync(
            db, storage, items.Where(m => m.ProductId != null).Select(m => m.ProductId!.Value), ct);
        if (images.Count > 0)
            items = items.ConvertAll(m => m.ProductId is { } id && images.TryGetValue(id, out var url) ? m with { ImageUrl = url } : m);

        return Ok(items);
    }

    [HttpPost]
    [RequireBusinessTenant]
    public async Task<ActionResult<ProjectMaterialDto>> Create(
        Guid projectId, SaveProjectMaterialRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (!await db.Projects.AnyAsync(p => p.Id == projectId, ct)) return NotFound();
        if (await LockedAsync(projectId, ct) is { } locked) return BadRequest(new { message = locked });
        request = await FromProductAsync(request, ct);
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });
        if (await UnknownProductAsync(request.ProductId, ct)) return BadRequest(new { message = ProductMissing });
        if (await ProjectTaskLink.ProblemAsync(db, projectId, request.ProjectTaskId, ct) is { } wrongTask)
        {
            return BadRequest(new { message = wrongTask });
        }

        // Max + 1, not a count: deleting the third of four rows would otherwise hand its rank
        // to the next line added, and two rows sharing a rank is a table that shuffles itself.
        var lastSortOrder = await db.ProjectMaterials
            .Where(m => m.ProjectId == projectId)
            .MaxAsync(m => (int?)m.SortOrder, ct);

        var material = new ProjectMaterial
        {
            TenantId = tenantId,
            ProjectId = projectId,
            ProductId = request.ProductId,
            Code = Clean(request.Code),
            Description = request.Description!.Trim(),
            Unit = Clean(request.Unit),
            Quantity = request.Quantity,
            PurchasePrice = request.PurchasePrice,
            MarginPercent = request.MarginPercent,
            UnitPrice = request.UnitPrice ?? 0m,
            ProjectTaskId = request.ProjectTaskId,
            SortOrder = (lastSortOrder ?? -1) + 1
        };

        db.ProjectMaterials.Add(material);
        await db.SaveChangesAsync(ct);

        return Ok(Map(material));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<ProjectMaterialDto>> Update(
        Guid projectId, Guid id, SaveProjectMaterialRequest request, CancellationToken ct)
    {
        // Matched on the project too, not on the id alone: a line filed against another job is
        // a not-found here rather than something this route will quietly rewrite.
        var material = await db.ProjectMaterials
            .FirstOrDefaultAsync(m => m.Id == id && m.ProjectId == projectId, ct);
        if (material is null) return NotFound();
        if (await LockedAsync(projectId, ct) is { } locked) return BadRequest(new { message = locked });
        request = await FromProductAsync(request, ct);
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });
        if (await UnknownProductAsync(request.ProductId, ct)) return BadRequest(new { message = ProductMissing });
        if (await ProjectTaskLink.ProblemAsync(db, projectId, request.ProjectTaskId, ct) is { } wrongTask)
        {
            return BadRequest(new { message = wrongTask });
        }

        material.ProductId = request.ProductId;
        material.Code = Clean(request.Code);
        material.Description = request.Description!.Trim();
        material.Unit = Clean(request.Unit);
        material.Quantity = request.Quantity;
        // The crew never sees the prices, so what it sends back for them is not a price: the
        // line keeps the one the office set, unless the crew picked another product.
        var crew = currentUser.Role == UserRole.TenantUser;
        if (!crew || material.ProductId != request.ProductId || material.UnitPrice == 0)
        {
            if (crew && request.ProductId is { } pid
                && await db.Products.AsNoTracking().Where(p => p.Id == pid)
                    .Select(p => new { p.PurchasePrice, p.MarginPercent, p.SellingPrice }).FirstOrDefaultAsync(ct) is { } product)
            {
                material.PurchasePrice = product.PurchasePrice;
                material.MarginPercent = product.MarginPercent;
                material.UnitPrice = product.SellingPrice ?? 0m;
            }
            else if (!crew)
            {
                material.PurchasePrice = request.PurchasePrice;
                material.MarginPercent = request.MarginPercent;
                material.UnitPrice = request.UnitPrice ?? 0m;
            }
        }
        material.ProjectTaskId = request.ProjectTaskId;
        material.UpdatedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);

        return Ok(Map(material));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid projectId, Guid id, CancellationToken ct)
    {
        var material = await db.ProjectMaterials
            .FirstOrDefaultAsync(m => m.Id == id && m.ProjectId == projectId, ct);
        if (material is null) return NotFound();
        if (await LockedAsync(projectId, ct) is { } locked) return BadRequest(new { message = locked });

        // The ranks of the rows below are left alone: they are only an order, and renumbering
        // three hundred lines to close a gap is work whose result nobody can see.
        db.ProjectMaterials.Remove(material);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private const string ProductMissing = "Ce produit n'existe pas.";

    /// <summary>
    /// A line naming a product, with what was left out taken from that product: an assistant or
    /// an import that says "two of product X" should not also have to copy its title and price.
    /// </summary>
    private async Task<SaveProjectMaterialRequest> FromProductAsync(SaveProjectMaterialRequest request, CancellationToken ct)
    {
        if (request.ProductId is not { } productId) return request;
        if (!string.IsNullOrWhiteSpace(request.Description) && request.UnitPrice is not null) return request;

        var product = await db.Products.AsNoTracking()
            .Where(p => p.Id == productId)
            .Select(p => new { p.Title, p.Code, p.Unit, p.PurchasePrice, p.MarginPercent, p.SellingPrice })
            .FirstOrDefaultAsync(ct);
        if (product is null) return request;

        var fromProduct = request.UnitPrice is null;
        return request with
        {
            Description = string.IsNullOrWhiteSpace(request.Description) ? product.Title : request.Description,
            Code = request.Code ?? product.Code,
            Unit = request.Unit ?? product.Unit,
            UnitPrice = request.UnitPrice ?? product.SellingPrice ?? 0m,
            PurchasePrice = fromProduct ? request.PurchasePrice ?? product.PurchasePrice : request.PurchasePrice,
            MarginPercent = fromProduct ? request.MarginPercent ?? product.MarginPercent : request.MarginPercent,
        };
    }

    private static string? Problem(SaveProjectMaterialRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Description)) return "La description est obligatoire.";
        if (request.Description!.Trim().Length > 500) return "La description est trop longue.";
        if (request.Code?.Trim().Length > 60) return "Le code est trop long.";
        if (request.Unit?.Trim().Length > 20) return "L'unité est trop longue.";
        if (request.Quantity <= 0) return "La quantité doit être supérieure à zéro.";
        if (request.PurchasePrice is < 0 || request.UnitPrice < 0)
        {
            return "Un prix ne peut pas être négatif.";
        }

        return null;
    }

    /// <summary>
    /// Checks the product against this tenant's own catalogue. The query filter is what makes
    /// another company's id simply not exist here, but an id that points nowhere has to be
    /// refused rather than stored: a line claiming a product nobody can read is a line whose
    /// origin can never be checked again.
    /// </summary>
    private async Task<bool> UnknownProductAsync(Guid? productId, CancellationToken ct)
    {
        if (productId is not { } id) return false;
        return !await db.Products.AnyAsync(p => p.Id == id, ct);
    }

    /// <summary>
    /// The refusal to hand back when the job has been billed, or null while it is open.
    ///
    /// Read from the project on every write rather than trusted from the request: this row is
    /// one of the figures the client was charged from, and the browser is not the authority on
    /// whether that invoice has gone out.
    /// </summary>
    private async Task<string?> LockedAsync(Guid projectId, CancellationToken ct)
    {
        var status = await db.Projects.Where(p => p.Id == projectId)
            .Select(p => (ProjectStatus?)p.Status)
            .FirstOrDefaultAsync(ct);

        return status is null ? null : ProjectLock.Problem(status.Value);
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static ProjectMaterialDto Map(ProjectMaterial m) => new(
        m.Id,
        m.ProductId,
        m.Code,
        m.Description,
        m.Unit,
        m.Quantity,
        m.PurchasePrice,
        m.MarginPercent,
        m.UnitPrice,
        m.SortOrder,
        m.ProjectTaskId,
        // Null even when a task is attached: this overload maps an entity that was just
        // written, with no navigation loaded. The list and the single-row GET both project
        // through ToDto(), which does carry the title.
        null,
        m.CreatedAt,
        m.UpdatedAt,
        m.ProjectAssemblyId);

    private static System.Linq.Expressions.Expression<Func<ProjectMaterial, ProjectMaterialDto>> ToDto() =>
        m => new ProjectMaterialDto(
            m.Id,
            m.ProductId,
            m.Code,
            m.Description,
            m.Unit,
            m.Quantity,
            m.PurchasePrice,
            m.MarginPercent,
            m.UnitPrice,
            m.SortOrder,
            m.ProjectTaskId,
            m.ProjectTask == null ? null : m.ProjectTask.Title,
            m.CreatedAt,
            m.UpdatedAt,
            m.ProjectAssemblyId,
            m.ProjectAssembly == null ? null : m.ProjectAssembly.Name);
}
