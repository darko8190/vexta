using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Features.Addresses;

/// <summary>
/// The company's own kinds of client address (Chantier, Entrepôt, Chalet), beside the three
/// built in. Grown from the address form's dropdown, so Create hands back the existing kind
/// when the name is already on the list, as the kinds of asset do.
/// </summary>
[ApiController]
[Route("api/types-adresses")]
[StaffOnly]
[Authorize(Roles = Roles.Staff)]
[RequireActiveSubscription]
public class AddressTypesController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<AddressCustomTypeDto>>> List(CancellationToken ct)
    {
        var items = await db.AddressCustomTypes.AsNoTracking()
            .OrderBy(t => t.Name)
            .Select(t => new AddressCustomTypeDto(t.Id, t.Name, t.Addresses.Count))
            .ToListAsync(ct);
        return Ok(items);
    }

    [HttpPost]
    [Authorize(Roles = Roles.Managers)]
    [RequireBusinessTenant]
    public async Task<ActionResult<AddressCustomTypeDto>> Create(SaveAddressCustomTypeRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        var name = request.Name?.Trim() ?? "";
        if (name.Length == 0) return BadRequest(new { message = "Le nom du type est obligatoire." });
        if (name.Length > 100) return BadRequest(new { message = "Le nom du type est trop long." });

        var existing = await db.AddressCustomTypes.AsNoTracking()
            .FirstOrDefaultAsync(t => t.Name.ToLower() == name.ToLower(), ct);
        if (existing is not null) return Ok(new AddressCustomTypeDto(existing.Id, existing.Name, 0));

        var type = new AddressCustomType { TenantId = tenantId, Name = name };
        db.AddressCustomTypes.Add(type);
        await db.SaveChangesAsync(ct);
        return Ok(new AddressCustomTypeDto(type.Id, type.Name, 0));
    }

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var type = await db.AddressCustomTypes.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type is null) return NotFound();

        // Refused rather than emptied: the addresses would lose the word that says what they are.
        var inUse = await db.Addresses.CountAsync(a => a.CustomTypeId == id, ct);
        if (inUse > 0)
        {
            return Conflict(new
            {
                message = inUse == 1
                    ? "Une adresse utilise ce type. Changez-la d'abord."
                    : $"{inUse} adresses utilisent ce type. Changez-les d'abord."
            });
        }

        db.AddressCustomTypes.Remove(type);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
