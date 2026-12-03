using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Calendar;

/// <summary>
/// Writes a person's Vexta shifts into their own Google or Outlook calendar, one way.
///
/// The app registered at Google and at Microsoft is Vexta's own — the same one that signs people
/// in with those accounts — so the person presses Connecter, says yes, and is done: nobody has to
/// create anything at Google or Microsoft but Vexta, once.
///
/// One way on purpose: Vexta writes the events and keeps them up to date, and reads nothing back.
/// That asks the least of the person's account (the events Vexta writes, not their whole agenda)
/// and leaves no question of which side wins when the two disagree.
/// </summary>
public class CalendarSync(
    VextaDbContext db,
    IHttpClientFactory httpClientFactory,
    ISecretProtector protector,
    IConfiguration configuration,
    ILogger<CalendarSync> logger)
{
    /// <summary>A week back, so a shift moved yesterday is still corrected; three months ahead.</summary>
    private const int DaysBack = 7;
    private const int DaysAhead = 90;

    private const string GoogleScopes = "openid email https://www.googleapis.com/auth/calendar.events";
    private const string MicrosoftScopes = "offline_access openid email User.Read Calendars.ReadWrite";

    public record ProviderKeys(string ClientId, string ClientSecret);

    /// <summary>The app's keys for this provider, or null when Vexta has none configured.</summary>
    public ProviderKeys? Keys(CalendarProvider provider)
    {
        var section = configuration.GetSection($"Authentication:{provider}");
        var id = section["ClientId"];
        var secret = section["ClientSecret"];
        return string.IsNullOrWhiteSpace(id) || string.IsNullOrWhiteSpace(secret) ? null : new ProviderKeys(id, secret);
    }

    private string MicrosoftTenant => configuration["Authentication:Microsoft:Tenant"] is { Length: > 0 } t ? t : "common";

    public string AuthorizeUrl(CalendarProvider provider, ProviderKeys keys, string redirectUri, string state)
    {
        var query = provider == CalendarProvider.Google
            ? new Dictionary<string, string>
            {
                ["client_id"] = keys.ClientId,
                ["redirect_uri"] = redirectUri,
                ["response_type"] = "code",
                ["scope"] = GoogleScopes,
                // offline + consent: the only way Google hands over a refresh token every time.
                ["access_type"] = "offline",
                ["prompt"] = "consent",
                ["include_granted_scopes"] = "true",
                ["state"] = state,
            }
            : new Dictionary<string, string>
            {
                ["client_id"] = keys.ClientId,
                ["redirect_uri"] = redirectUri,
                ["response_type"] = "code",
                ["response_mode"] = "query",
                ["scope"] = MicrosoftScopes,
                ["prompt"] = "select_account",
                ["state"] = state,
            };

        var root = provider == CalendarProvider.Google
            ? "https://accounts.google.com/o/oauth2/v2/auth"
            : $"https://login.microsoftonline.com/{MicrosoftTenant}/oauth2/v2.0/authorize";
        return root + "?" + string.Join("&", query.Select(kv => $"{kv.Key}={Uri.EscapeDataString(kv.Value)}"));
    }

    /// <summary>Trades the code the provider sent back for a refresh token and the account's address.</summary>
    public async Task<(string? RefreshToken, string? Email, string? Error)> ExchangeAsync(
        CalendarProvider provider, ProviderKeys keys, string code, string redirectUri, CancellationToken ct)
    {
        var form = new Dictionary<string, string>
        {
            ["client_id"] = keys.ClientId,
            ["client_secret"] = keys.ClientSecret,
            ["code"] = code,
            ["redirect_uri"] = redirectUri,
            ["grant_type"] = "authorization_code",
        };
        if (provider == CalendarProvider.Microsoft) form["scope"] = MicrosoftScopes;

        var token = await PostFormAsync(TokenUrl(provider), form, ct);
        if (token is null) return (null, null, "Le fournisseur a refusé la connexion. Réessayez.");

        var refresh = token["refresh_token"]?.GetValue<string>();
        if (string.IsNullOrEmpty(refresh)) return (null, null, "Le fournisseur n'a pas donné d'accès durable. Réessayez.");

        string? email = null;
        if (token["id_token"]?.GetValue<string>() is { } idToken) email = EmailFromIdToken(idToken);
        if (email is null && provider == CalendarProvider.Microsoft && token["access_token"]?.GetValue<string>() is { } access)
        {
            var me = await SendAsync(HttpMethod.Get, "https://graph.microsoft.com/v1.0/me", access, null, ct);
            email = me.Body?["mail"]?.GetValue<string>() ?? me.Body?["userPrincipalName"]?.GetValue<string>();
        }

        return (refresh, email, null);
    }

    /// <summary>
    /// Brings one calendar in line with the person's shifts. Never throws: what went wrong is
    /// written on the connection, in words the person can act on.
    /// </summary>
    public async Task SyncAsync(CalendarConnection connection, CancellationToken ct)
    {
        try
        {
            connection.LastError = await SyncCoreAsync(connection, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Synchronisation d'agenda {Provider} échouée pour {UserId}.", connection.Provider, connection.UserId);
            connection.LastError = "La synchronisation a échoué. Elle sera retentée automatiquement.";
        }

        if (connection.LastError is null) connection.LastSyncedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Removes every event Vexta wrote, then forgets the link. Best effort at the provider.</summary>
    public async Task DisconnectAsync(CalendarConnection connection, CancellationToken ct)
    {
        try
        {
            if (Keys(connection.Provider) is { } keys && await AccessTokenAsync(connection, keys, ct) is { } access)
            {
                var links = await db.CalendarEventLinks.Where(l => l.ConnectionId == connection.Id).ToListAsync(ct);
                foreach (var link in links)
                {
                    await SendAsync(HttpMethod.Delete, EventUrl(connection.Provider, link.ExternalId), access, null, ct);
                }

                if (connection.Provider == CalendarProvider.Google)
                {
                    await PostFormAsync("https://oauth2.googleapis.com/revoke",
                        new Dictionary<string, string> { ["token"] = protector.Unprotect(connection.EncryptedRefreshToken) }, ct);
                }
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Nettoyage de l'agenda {Provider} incomplet à la déconnexion.", connection.Provider);
        }

        db.CalendarConnections.Remove(connection);
        await db.SaveChangesAsync(ct);
    }

    private async Task<string?> SyncCoreAsync(CalendarConnection connection, CancellationToken ct)
    {
        if (Keys(connection.Provider) is not { } keys)
        {
            return "La connexion à cet agenda n'est plus offerte par Vexta.";
        }

        var access = await AccessTokenAsync(connection, keys, ct);
        if (access is null)
        {
            return $"L'accès à votre agenda {Label(connection.Provider)} a été retiré ou a expiré. Déconnectez-le puis connectez-le de nouveau.";
        }

        var today = BusinessDay.Today;
        var from = today.AddDays(-DaysBack);
        var to = today.AddDays(DaysAhead);

        // Every company the person works for: their calendar is one, whatever the employer.
        var shifts = await db.ScheduleShifts.IgnoreQueryFilters().AsNoTracking()
            .Where(s => s.Employee!.UserId == connection.UserId && s.Date >= from && s.Date <= to)
            .Select(s => new ShiftRow(
                s.Id, s.Date, s.StartTime, s.EndTime, s.Note,
                db.Tenants.IgnoreQueryFilters().Where(t => t.Id == s.TenantId).Select(t => t.Name).FirstOrDefault(),
                s.Project == null ? null : (int?)s.Project.Number,
                s.Project == null ? null : s.Project.Description,
                s.Project == null || s.Project.SiteAddress == null ? null
                    : s.Project.SiteAddress.Line1 + ", " + s.Project.SiteAddress.City))
            .ToListAsync(ct);

        var links = await db.CalendarEventLinks.Where(l => l.ConnectionId == connection.Id).ToListAsync(ct);
        var byShift = links.ToDictionary(l => l.ShiftId);
        var current = shifts.Select(s => s.Id).ToHashSet();

        foreach (var shift in shifts)
        {
            var body = EventBody(connection.Provider, shift);
            var fingerprint = Fingerprint(body);

            if (byShift.TryGetValue(shift.Id, out var link))
            {
                if (link.Fingerprint == fingerprint) continue;

                var updated = await SendAsync(
                    connection.Provider == CalendarProvider.Google ? HttpMethod.Put : HttpMethod.Patch,
                    EventUrl(connection.Provider, link.ExternalId), access, body, ct);

                if (updated.Status is HttpStatusCode.NotFound or HttpStatusCode.Gone)
                {
                    // Deleted by hand in the calendar: written again, since the shift still stands.
                    var created = await SendAsync(HttpMethod.Post, EventsUrl(connection.Provider), access, body, ct);
                    if (created.Body?["id"]?.GetValue<string>() is not { } newId) return Failure(connection.Provider, created.Status);
                    link.ExternalId = newId;
                }
                else if (!updated.Ok)
                {
                    return Failure(connection.Provider, updated.Status);
                }

                link.Fingerprint = fingerprint;
                link.UpdatedAt = DateTimeOffset.UtcNow;
            }
            else
            {
                var created = await SendAsync(HttpMethod.Post, EventsUrl(connection.Provider), access, body, ct);
                if (created.Body?["id"]?.GetValue<string>() is not { } id) return Failure(connection.Provider, created.Status);
                db.CalendarEventLinks.Add(new CalendarEventLink
                {
                    ConnectionId = connection.Id,
                    ShiftId = shift.Id,
                    ExternalId = id,
                    Fingerprint = fingerprint,
                });
            }
        }

        // Events whose shift is no longer this person's in the window.
        var stale = links.Where(l => !current.Contains(l.ShiftId)).ToList();
        if (stale.Count > 0)
        {
            var staleIds = stale.Select(l => l.ShiftId).ToList();
            // A shift that simply slid into the past is history: its event stays, only the link goes.
            var past = await db.ScheduleShifts.IgnoreQueryFilters().AsNoTracking()
                .Where(s => staleIds.Contains(s.Id) && s.Date < from && s.Employee!.UserId == connection.UserId)
                .Select(s => s.Id)
                .ToListAsync(ct);

            foreach (var link in stale)
            {
                if (!past.Contains(link.ShiftId))
                {
                    var deleted = await SendAsync(HttpMethod.Delete, EventUrl(connection.Provider, link.ExternalId), access, null, ct);
                    if (!deleted.Ok && deleted.Status is not (HttpStatusCode.NotFound or HttpStatusCode.Gone))
                    {
                        return Failure(connection.Provider, deleted.Status);
                    }
                }
                db.CalendarEventLinks.Remove(link);
            }
        }

        return null;
    }

    private sealed record ShiftRow(
        Guid Id, DateOnly Date, TimeOnly Start, TimeOnly End, string? Note,
        string? Company, int? ProjectNumber, string? ProjectDescription, string? Site);

    private static JsonObject EventBody(CalendarProvider provider, ShiftRow shift)
    {
        var title = shift.ProjectNumber is { } number
            ? $"Quart — P-{number:0000}{(string.IsNullOrWhiteSpace(shift.ProjectDescription) ? "" : " · " + Shorten(shift.ProjectDescription, 60))}"
            : $"Quart — {shift.Company}";

        var lines = new List<string>();
        if (shift.Company is not null) lines.Add(shift.Company);
        if (!string.IsNullOrWhiteSpace(shift.Note)) lines.Add(shift.Note.Trim());
        lines.Add("Ajouté par Vexta. Les changements se font dans Vexta, pas ici.");
        var description = string.Join("\n", lines);

        // A shift that ends at or before it starts runs past midnight.
        var start = shift.Date.ToDateTime(shift.Start);
        var end = (shift.End <= shift.Start ? shift.Date.AddDays(1) : shift.Date).ToDateTime(shift.End);
        const string format = "yyyy-MM-ddTHH:mm:ss";

        if (provider == CalendarProvider.Google)
        {
            var google = new JsonObject
            {
                ["summary"] = title,
                ["description"] = description,
                ["start"] = new JsonObject { ["dateTime"] = start.ToString(format), ["timeZone"] = "America/Toronto" },
                ["end"] = new JsonObject { ["dateTime"] = end.ToString(format), ["timeZone"] = "America/Toronto" },
            };
            if (shift.Site is not null) google["location"] = shift.Site;
            return google;
        }

        var outlook = new JsonObject
        {
            ["subject"] = title,
            ["body"] = new JsonObject { ["contentType"] = "text", ["content"] = description },
            ["start"] = new JsonObject { ["dateTime"] = start.ToString(format), ["timeZone"] = "Eastern Standard Time" },
            ["end"] = new JsonObject { ["dateTime"] = end.ToString(format), ["timeZone"] = "Eastern Standard Time" },
        };
        if (shift.Site is not null) outlook["location"] = new JsonObject { ["displayName"] = shift.Site };
        return outlook;
    }

    private static string Shorten(string text, int max)
    {
        text = text.ReplaceLineEndings(" ").Trim();
        return text.Length <= max ? text : text[..(max - 1)].TrimEnd() + "…";
    }

    private static string Fingerprint(JsonObject body) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(body.ToJsonString())))[..32];

    private static string Label(CalendarProvider provider) => provider == CalendarProvider.Google ? "Google" : "Outlook";

    private static string Failure(CalendarProvider provider, HttpStatusCode status) => status switch
    {
        HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden =>
            $"Votre agenda {Label(provider)} refuse les modifications de Vexta. Déconnectez-le puis connectez-le de nouveau.",
        _ => $"Votre agenda {Label(provider)} n'a pas répondu correctement (HTTP {(int)status}). La synchronisation sera retentée.",
    };

    // ---- Provider plumbing ----

    private string TokenUrl(CalendarProvider provider) => provider == CalendarProvider.Google
        ? "https://oauth2.googleapis.com/token"
        : $"https://login.microsoftonline.com/{MicrosoftTenant}/oauth2/v2.0/token";

    private static string EventsUrl(CalendarProvider provider) => provider == CalendarProvider.Google
        ? "https://www.googleapis.com/calendar/v3/calendars/primary/events"
        : "https://graph.microsoft.com/v1.0/me/events";

    private static string EventUrl(CalendarProvider provider, string id) => $"{EventsUrl(provider)}/{Uri.EscapeDataString(id)}";

    /// <summary>A fresh access token, or null when the person has withdrawn Vexta's access.</summary>
    private async Task<string?> AccessTokenAsync(CalendarConnection connection, ProviderKeys keys, CancellationToken ct)
    {
        var form = new Dictionary<string, string>
        {
            ["client_id"] = keys.ClientId,
            ["client_secret"] = keys.ClientSecret,
            ["refresh_token"] = protector.Unprotect(connection.EncryptedRefreshToken),
            ["grant_type"] = "refresh_token",
        };
        if (connection.Provider == CalendarProvider.Microsoft) form["scope"] = MicrosoftScopes;

        var token = await PostFormAsync(TokenUrl(connection.Provider), form, ct);
        if (token?["access_token"]?.GetValue<string>() is not { } access) return null;

        // Microsoft hands a new refresh token with each use; the old one keeps working for a
        // while, but the new one is the one to keep.
        if (token["refresh_token"]?.GetValue<string>() is { Length: > 0 } rotated)
        {
            connection.EncryptedRefreshToken = protector.Protect(rotated);
        }
        return access;
    }

    private async Task<JsonNode?> PostFormAsync(string url, Dictionary<string, string> form, CancellationToken ct)
    {
        var http = httpClientFactory.CreateClient();
        using var response = await http.PostAsync(url, new FormUrlEncodedContent(form), ct);
        var text = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode)
        {
            logger.LogWarning("Agenda : {Url} a répondu {Status} : {Body}", url, (int)response.StatusCode, text.Length > 300 ? text[..300] : text);
            return null;
        }
        return string.IsNullOrWhiteSpace(text) ? new JsonObject() : JsonNode.Parse(text);
    }

    private async Task<(bool Ok, HttpStatusCode Status, JsonNode? Body)> SendAsync(
        HttpMethod method, string url, string accessToken, JsonObject? body, CancellationToken ct)
    {
        var http = httpClientFactory.CreateClient();
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        if (body is not null)
        {
            request.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        }

        using var response = await http.SendAsync(request, ct);
        var text = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode && response.StatusCode is not (HttpStatusCode.NotFound or HttpStatusCode.Gone))
        {
            logger.LogWarning("Agenda : {Method} {Url} a répondu {Status} : {Body}",
                method, url, (int)response.StatusCode, text.Length > 300 ? text[..300] : text);
        }

        JsonNode? parsed = null;
        if (!string.IsNullOrWhiteSpace(text))
        {
            try { parsed = JsonNode.Parse(text); } catch (JsonException) { }
        }
        return (response.IsSuccessStatusCode, response.StatusCode, parsed);
    }

    private static string? EmailFromIdToken(string idToken)
    {
        var parts = idToken.Split('.');
        if (parts.Length < 2) return null;
        var payload = parts[1].Replace('-', '+').Replace('_', '/');
        payload = payload.PadRight(payload.Length + (4 - payload.Length % 4) % 4, '=');
        try
        {
            var json = JsonNode.Parse(Convert.FromBase64String(payload));
            return json?["email"]?.GetValue<string>() ?? json?["preferred_username"]?.GetValue<string>();
        }
        catch (Exception ex) when (ex is FormatException or JsonException)
        {
            return null;
        }
    }
}
