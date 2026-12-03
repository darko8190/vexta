using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Orders;

/// <summary>
/// The super admin's switch that stops every company taking orders at once, and starts them again.
///
/// It is the presence of the row that pauses, not its value: the value is encrypted like every
/// platform setting, and the gate every order passes through should not have to decrypt anything
/// to know whether the shop is shut. The row's own date says since when.
///
/// Nothing a company chose is touched: each keeps its own "accepts orders" switch as it was, so
/// lifting the pause puts every basket back exactly where it stood.
/// </summary>
public static class OrdersPause
{
    public static Task<bool> IsPausedAsync(VextaDbContext db, CancellationToken ct) =>
        db.PlatformSettings.AsNoTracking().AnyAsync(s => s.Key == PlatformSettingKeys.OrdersPaused, ct);

    public static async Task<DateTimeOffset?> PausedSinceAsync(VextaDbContext db, CancellationToken ct) =>
        await db.PlatformSettings.AsNoTracking()
            .Where(s => s.Key == PlatformSettingKeys.OrdersPaused)
            .Select(s => (DateTimeOffset?)s.UpdatedAt)
            .FirstOrDefaultAsync(ct);
}

public record OrdersPauseDto(bool Paused, DateTimeOffset? Since);

public record SetOrdersPauseRequest(bool Paused);

[ApiController]
[Route("api/admin/commandes/pause")]
[Authorize(Roles = Roles.Platform)]
public class AdminOrdersPauseController(VextaDbContext db, IPlatformSettingsService settings) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<OrdersPauseDto>> Get(CancellationToken ct)
    {
        var since = await OrdersPause.PausedSinceAsync(db, ct);
        return Ok(new OrdersPauseDto(since is not null, since));
    }

    [HttpPut]
    public async Task<ActionResult<OrdersPauseDto>> Set(SetOrdersPauseRequest request, CancellationToken ct)
    {
        if (request.Paused)
        {
            // Already paused keeps its first date: "since" is when the shops closed, not when
            // somebody last pressed the button.
            if (!await OrdersPause.IsPausedAsync(db, ct))
            {
                await settings.SetAsync(PlatformSettingKeys.OrdersPaused, "true", ct);
            }
        }
        else
        {
            await settings.ClearAsync(PlatformSettingKeys.OrdersPaused, ct);
        }

        var since = await OrdersPause.PausedSinceAsync(db, ct);
        return Ok(new OrdersPauseDto(since is not null, since));
    }
}
