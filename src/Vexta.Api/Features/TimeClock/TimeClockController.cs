using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Features.Auth;
using Vexta.Api.Services;

namespace Vexta.Api.Features.TimeClock;

public record TimeClockDeviceDto(
    Guid Id, string Name, string? Location, int InactivityMinutes, bool IsActive, DateTimeOffset? LastUsedAt, DateTimeOffset CreatedAt);

public record SaveTimeClockDeviceRequest(string Name, string? Location, int InactivityMinutes, bool IsActive = true);

/// <summary>The key a device is opened with. Shown once: only its hash is kept.</summary>
public record TimeClockKeyDto(TimeClockDeviceDto Device, string Key);

/// <summary>What the device shows before anybody types: whose it is and how long a session lasts.</summary>
public record TimeClockInfoDto(string DeviceName, string? Location, string CompanyName, int InactivityMinutes);

public record TimeClockSignInRequest(string Key, string Pin);

public record TimeClockSignInResponse(string AccessToken, UserDto User, int InactivityMinutes);

public record SetClockPinRequest(string? Pin);

public record ClockPinStatusDto(bool HasCode);

/// <summary>A company's time clocks, from Paramètres › Horodateurs.</summary>
[ApiController]
[Route("api/horodateurs")]
[Authorize(Roles = Roles.Owner)]
[StaffOnly]
[RequireBusinessTenant]
public class TimeClockDevicesController(VextaDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<TimeClockDeviceDto>>> List(CancellationToken ct) =>
        Ok(await db.TimeClockDevices.AsNoTracking()
            .OrderBy(d => d.Name)
            .Select(d => new TimeClockDeviceDto(d.Id, d.Name, d.Location, d.InactivityMinutes, d.IsActive, d.LastUsedAt, d.CreatedAt))
            .ToListAsync(ct));

    [HttpPost]
    public async Task<ActionResult<TimeClockKeyDto>> Create(SaveTimeClockDeviceRequest request, CancellationToken ct)
    {
        if (currentUser.TenantId is not { } tenantId) return Forbid();
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });

        var key = InvitationToken.Create();
        var device = new TimeClockDevice { TenantId = tenantId, Name = "", KeyHash = InvitationToken.Hash(key) };
        Apply(device, request);
        db.TimeClockDevices.Add(device);
        await db.SaveChangesAsync(ct);
        return Ok(new TimeClockKeyDto(ToDto(device), key));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<TimeClockDeviceDto>> Update(Guid id, SaveTimeClockDeviceRequest request, CancellationToken ct)
    {
        var device = await db.TimeClockDevices.FirstOrDefaultAsync(d => d.Id == id, ct);
        if (device is null) return NotFound();
        if (Problem(request) is { } problem) return BadRequest(new { message = problem });
        Apply(device, request);
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(device));
    }

    /// <summary>A new key, for a device replaced or a key that got out. The old one stops working.</summary>
    [HttpPost("{id:guid}/cle")]
    public async Task<ActionResult<TimeClockKeyDto>> NewKey(Guid id, CancellationToken ct)
    {
        var device = await db.TimeClockDevices.FirstOrDefaultAsync(d => d.Id == id, ct);
        if (device is null) return NotFound();
        var key = InvitationToken.Create();
        device.KeyHash = InvitationToken.Hash(key);
        device.FailedAttempts = 0;
        device.LockedUntil = null;
        device.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(new TimeClockKeyDto(ToDto(device), key));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var device = await db.TimeClockDevices.FirstOrDefaultAsync(d => d.Id == id, ct);
        if (device is null) return NotFound();
        db.TimeClockDevices.Remove(device);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static string? Problem(SaveTimeClockDeviceRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Name)) return "Donnez un nom à l'horodateur.";
        if (r.Name.Trim().Length > 100) return "Le nom ne peut pas dépasser 100 caractères.";
        if (r.Location is { Length: > 200 }) return "L'endroit ne peut pas dépasser 200 caractères.";
        if (r.InactivityMinutes is < 1 or > 240) return "La déconnexion automatique doit être entre 1 et 240 minutes.";
        return null;
    }

    private static void Apply(TimeClockDevice device, SaveTimeClockDeviceRequest r)
    {
        device.Name = r.Name.Trim();
        device.Location = string.IsNullOrWhiteSpace(r.Location) ? null : r.Location.Trim();
        device.InactivityMinutes = r.InactivityMinutes;
        device.IsActive = r.IsActive;
        device.UpdatedAt = DateTimeOffset.UtcNow;
    }

    internal static TimeClockDeviceDto ToDto(TimeClockDevice d) =>
        new(d.Id, d.Name, d.Location, d.InactivityMinutes, d.IsActive, d.LastUsedAt, d.CreatedAt);
}

/// <summary>An employee's time clock code, set from their file by an administrator.</summary>
[ApiController]
[Route("api/employees/{id:guid}/code-horodateur")]
[Authorize(Roles = Roles.Owner)]
[StaffOnly]
public class EmployeeClockPinController(VextaDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<ClockPinStatusDto>> Get(Guid id, CancellationToken ct)
    {
        var employee = await db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == id, ct);
        return employee is null ? NotFound() : Ok(new ClockPinStatusDto(employee.ClockPinHash != null));
    }

    /// <summary>Four to eight digits. Blank removes the code.</summary>
    [HttpPut]
    public async Task<ActionResult<ClockPinStatusDto>> Set(Guid id, SetClockPinRequest request, CancellationToken ct)
    {
        var employee = await db.Employees.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (employee is null) return NotFound();

        var pin = request.Pin?.Trim();
        if (string.IsNullOrEmpty(pin))
        {
            employee.ClockPinHash = null;
        }
        else
        {
            if (pin.Length is < 4 or > 8 || !pin.All(char.IsAsciiDigit))
                return BadRequest(new { message = "Le code doit avoir de 4 à 8 chiffres." });
            var hash = TimeClockPins.Hash(employee.TenantId, pin);
            if (await db.Employees.AnyAsync(e => e.Id != id && e.ClockPinHash == hash, ct))
                return BadRequest(new { message = "Un autre employé a déjà ce code. Choisissez-en un autre." });
            employee.ClockPinHash = hash;
        }

        employee.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(new ClockPinStatusDto(employee.ClockPinHash != null));
    }
}

public static class TimeClockPins
{
    /// <summary>Salted with the company, so the same code in two companies is two different hashes.</summary>
    public static string Hash(Guid tenantId, string pin) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes($"{tenantId:N}:{pin}")));
}

/// <summary>
/// The device itself, with no session: it proves itself with its key, then an employee with
/// their code, and gets the same session a sign-in would give that employee in that company.
/// </summary>
[ApiController]
[Route("api/horodateur")]
[AllowAnonymous]
public class TimeClockSignInController(
    VextaDbContext db,
    UserManager<ApplicationUser> userManager,
    IWorkspaceService workspaces,
    ITokenService tokenService) : ControllerBase
{
    /// <summary>Wrong codes in a row before the device waits.</summary>
    private const int MaxAttempts = 5;
    private static readonly TimeSpan Lockout = TimeSpan.FromMinutes(2);

    [HttpGet("appareil")]
    public async Task<ActionResult<TimeClockInfoDto>> Info([FromHeader(Name = "X-Horodateur-Cle")] string? key, CancellationToken ct)
    {
        var device = await DeviceAsync(key, ct);
        if (device is null) return NotFound(new { message = "Cet horodateur n'est plus reconnu. Ouvrez-le de nouveau depuis Paramètres › Horodateurs." });

        var company = await db.Tenants.IgnoreQueryFilters().AsNoTracking()
            .Where(t => t.Id == device.TenantId).Select(t => t.Name).FirstOrDefaultAsync(ct);
        return Ok(new TimeClockInfoDto(device.Name, device.Location, company ?? "", device.InactivityMinutes));
    }

    [HttpPost("connexion")]
    public async Task<ActionResult<TimeClockSignInResponse>> SignIn(TimeClockSignInRequest request, CancellationToken ct)
    {
        var device = await DeviceAsync(request.Key, ct, tracked: true);
        if (device is null) return NotFound(new { message = "Cet horodateur n'est plus reconnu. Ouvrez-le de nouveau depuis Paramètres › Horodateurs." });

        var now = DateTimeOffset.UtcNow;
        if (device.LockedUntil > now)
            return StatusCode(StatusCodes.Status429TooManyRequests, new { message = "Trop d'essais. Attendez deux minutes et réessayez." });

        var pin = request.Pin?.Trim() ?? "";
        var hash = TimeClockPins.Hash(device.TenantId, pin);
        var employee = pin.Length is >= 4 and <= 8
            ? await db.Employees.IgnoreQueryFilters()
                .FirstOrDefaultAsync(e => e.TenantId == device.TenantId && e.ClockPinHash == hash, ct)
            : null;

        if (employee is null)
        {
            device.FailedAttempts++;
            if (device.FailedAttempts >= MaxAttempts)
            {
                device.LockedUntil = now.Add(Lockout);
                device.FailedAttempts = 0;
            }
            await db.SaveChangesAsync(ct);
            return BadRequest(new { message = "Ce code n'est pas reconnu." });
        }

        if (!employee.IsActive) return BadRequest(new { message = "Cet employé n'est plus actif." });
        if (employee.UserId is not { } userId)
            return BadRequest(new { message = "Cet employé n'a pas encore accès à l'application. Un administrateur peut l'inviter depuis sa fiche." });

        var user = await userManager.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        var membership = user is null ? null : await workspaces.FindAsync(userId, device.TenantId, ct);
        if (user is null || membership?.Tenant is null)
            return BadRequest(new { message = "Cet employé n'a pas accès à l'application." });

        device.FailedAttempts = 0;
        device.LockedUntil = null;
        device.LastUsedAt = now;
        await db.SaveChangesAsync(ct);

        return Ok(new TimeClockSignInResponse(
            tokenService.CreateAccessToken(user, membership),
            UserDto.ForWorkspace(user, membership.Tenant, membership.Role),
            device.InactivityMinutes));
    }

    private async Task<TimeClockDevice?> DeviceAsync(string? key, CancellationToken ct, bool tracked = false)
    {
        if (string.IsNullOrWhiteSpace(key)) return null;
        var hash = InvitationToken.Hash(key.Trim());
        var query = db.TimeClockDevices.IgnoreQueryFilters().Where(d => d.KeyHash == hash && d.IsActive);
        return tracked ? await query.FirstOrDefaultAsync(ct) : await query.AsNoTracking().FirstOrDefaultAsync(ct);
    }
}
