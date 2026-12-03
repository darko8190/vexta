using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Calendar;

public record CalendarProviderStatusDto(
    string Provider,
    /// <summary>Vexta has this provider's keys: the button can work.</summary>
    bool Available,
    bool Connected,
    string? AccountEmail,
    DateTimeOffset? LastSyncedAt,
    string? LastError);

public record CalendarConnectStartDto(string Url);

/// <summary>
/// The person's own calendars: which are linked, and the buttons that link, sync and unlink them.
/// Anybody signed in, in a company or in their personal space: it is their calendar, and only
/// their own row is ever read or written here.
/// </summary>
[ApiController]
[Route("api/agenda")]
[Authorize]
public class CalendarController(
    VextaDbContext db,
    CalendarSync sync,
    ICurrentUserService currentUser,
    ISecretProtector protector,
    IDataProtectionProvider dataProtection,
    IConfiguration configuration) : ControllerBase
{
    private static readonly TimeSpan StateLifetime = TimeSpan.FromMinutes(15);

    private ITimeLimitedDataProtector StateProtector =>
        dataProtection.CreateProtector("Vexta.Calendar.State").ToTimeLimitedDataProtector();

    private string FrontendUrl => configuration["Frontend:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:3000";

    [HttpGet]
    public async Task<ActionResult<List<CalendarProviderStatusDto>>> List(CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        var connections = await db.CalendarConnections.AsNoTracking().Where(c => c.UserId == userId).ToListAsync(ct);

        return Ok(Enum.GetValues<CalendarProvider>().Select(provider =>
        {
            var connection = connections.FirstOrDefault(c => c.Provider == provider);
            return new CalendarProviderStatusDto(
                provider.ToString(), sync.Keys(provider) is not null, connection is not null,
                connection?.AccountEmail, connection?.LastSyncedAt, connection?.LastError);
        }).ToList());
    }

    /// <summary>Where to send the browser to say yes at Google or Microsoft.</summary>
    [HttpPost("{provider}/connecter")]
    public ActionResult<CalendarConnectStartDto> Connect(string provider)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        if (!Enum.TryParse<CalendarProvider>(provider, true, out var which)) return NotFound();
        if (sync.Keys(which) is not { } keys)
        {
            return BadRequest(new { message = "Cette connexion n'est pas encore offerte par Vexta." });
        }

        var redirect = RedirectUri(which);
        // Who asked, and where the provider must send them back: checked on return, so a code
        // cannot be delivered to somebody else's account.
        var state = StateProtector.Protect($"{userId}|{redirect}", StateLifetime);
        return Ok(new CalendarConnectStartDto(sync.AuthorizeUrl(which, keys, redirect, state)));
    }

    /// <summary>
    /// The provider sends the browser back here. No session comes with it — this is a plain visit
    /// from Google or Microsoft — so who it is for is read from the state Vexta signed on the way out.
    /// </summary>
    [HttpGet("{provider}/retour")]
    [AllowAnonymous]
    public async Task<IActionResult> Return(string provider, [FromQuery] string? code, [FromQuery] string? state,
        [FromQuery] string? error, CancellationToken ct)
    {
        if (!Enum.TryParse<CalendarProvider>(provider, true, out var which) || sync.Keys(which) is not { } keys)
        {
            return Back("erreur");
        }
        if (error is not null) return Back("annule");
        if (string.IsNullOrEmpty(code) || string.IsNullOrEmpty(state)) return Back("erreur");

        Guid userId;
        string redirect;
        try
        {
            var parts = StateProtector.Unprotect(state).Split('|', 2);
            userId = Guid.Parse(parts[0]);
            redirect = parts[1];
        }
        catch (Exception)
        {
            return Back("expire");
        }

        var (refresh, email, problem) = await sync.ExchangeAsync(which, keys, code, redirect, ct);
        if (problem is not null || refresh is null) return Back("erreur");

        var connection = await db.CalendarConnections.FirstOrDefaultAsync(c => c.UserId == userId && c.Provider == which, ct);
        if (connection is null)
        {
            connection = new CalendarConnection { UserId = userId, Provider = which, EncryptedRefreshToken = protector.Protect(refresh) };
            db.CalendarConnections.Add(connection);
        }
        else
        {
            connection.EncryptedRefreshToken = protector.Protect(refresh);
        }
        connection.AccountEmail = email;
        connection.LastError = null;
        await db.SaveChangesAsync(ct);

        // The first sync right away, so the shifts are in the calendar when the person looks.
        await sync.SyncAsync(connection, ct);
        return Back(connection.LastError is null ? "connecte" : "erreur-synchro");
    }

    [HttpPost("{provider}/synchroniser")]
    public async Task<ActionResult<CalendarProviderStatusDto>> SyncNow(string provider, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        if (!Enum.TryParse<CalendarProvider>(provider, true, out var which)) return NotFound();
        var connection = await db.CalendarConnections.FirstOrDefaultAsync(c => c.UserId == userId && c.Provider == which, ct);
        if (connection is null) return NotFound();

        await sync.SyncAsync(connection, ct);
        return Ok(new CalendarProviderStatusDto(which.ToString(), sync.Keys(which) is not null, true,
            connection.AccountEmail, connection.LastSyncedAt, connection.LastError));
    }

    /// <summary>Takes Vexta's events out of the calendar and forgets the link.</summary>
    [HttpDelete("{provider}")]
    public async Task<IActionResult> Disconnect(string provider, CancellationToken ct)
    {
        if (currentUser.UserId is not { } userId) return Forbid();
        if (!Enum.TryParse<CalendarProvider>(provider, true, out var which)) return NotFound();
        var connection = await db.CalendarConnections.FirstOrDefaultAsync(c => c.UserId == userId && c.Provider == which, ct);
        if (connection is null) return NoContent();

        await sync.DisconnectAsync(connection, ct);
        return NoContent();
    }

    /// <summary>
    /// This route, as the browser reaches it. It must be registered as is at Google and at
    /// Microsoft, next to the sign-in ones.
    /// </summary>
    private string RedirectUri(CalendarProvider provider) =>
        $"{Request.Scheme}://{Request.Host}/api/agenda/{provider.ToString().ToLowerInvariant()}/retour";

    private RedirectResult Back(string outcome) => Redirect($"{FrontendUrl}/profil?agenda={outcome}");
}

/// <summary>Keeps every linked calendar in step with its shifts, every fifteen minutes.</summary>
public class CalendarSyncService(IServiceScopeFactory scopes, ILogger<CalendarSyncService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(45), stoppingToken); }
        catch (OperationCanceledException) { return; }

        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                List<Guid> ids;
                using (var scope = scopes.CreateScope())
                {
                    var db = scope.ServiceProvider.GetRequiredService<VextaDbContext>();
                    ids = await db.CalendarConnections.AsNoTracking().Select(c => c.Id).ToListAsync(stoppingToken);
                }

                // One scope per calendar: a slow or failing one does not hold the others' changes.
                foreach (var id in ids)
                {
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<VextaDbContext>();
                    var sync = scope.ServiceProvider.GetRequiredService<CalendarSync>();
                    if (await db.CalendarConnections.FirstOrDefaultAsync(c => c.Id == id, stoppingToken) is { } connection)
                    {
                        await sync.SyncAsync(connection, stoppingToken);
                    }
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Calendar sync pass failed.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
