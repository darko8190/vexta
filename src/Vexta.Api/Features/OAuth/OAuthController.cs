using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Features.Mcp;

namespace Vexta.Api.Features.OAuth;

/// <summary>
/// Vexta as an OAuth 2.1 authorization server for its own MCP server, so an assistant connects
/// with the person's Vexta account instead of a key copied by hand: in Claude, ChatGPT or any
/// MCP client, the address <c>…/api/mcp</c> is enough — the client finds the rest here, sends
/// the person to Vexta's consent page, and trades the code it gets back for its access.
///
/// That access is an ordinary MCP key, made for the occasion: it shows in Paramètres › Clés MCP
/// with the assistant's name, and is revoked there like any other.
///
/// The public half lives here: discovery, registration, the authorize redirect, the token
/// exchange. The consent itself is <see cref="OAuthConsentController"/>, behind the session.
/// </summary>
[ApiController]
[AllowAnonymous]
[EnableCors(CorsPolicy)]
public class OAuthController(
    VextaDbContext db,
    IConfiguration configuration,
    OAuthClientResolver clients,
    ILogger<OAuthController> logger) : ControllerBase
{
    /// <summary>Any origin: the clients are other people's applications, some in a browser.</summary>
    public const string CorsPolicy = "OAuthPublic";

    /// <summary>The ceiling per address on registration (Program.cs).</summary>
    public const string RateLimitPolicy = "oauth-public";

    public const string Scope = "vexta";
    public const string ClientIdStart = "vxc_";
    public static readonly TimeSpan CodeLifetime = TimeSpan.FromMinutes(5);

    private string Issuer => $"{Request.Scheme}://{Request.Host}{Request.PathBase}";
    private string McpResource => $"{Issuer}/api/mcp";
    private string FrontendUrl => configuration["Frontend:BaseUrl"]?.TrimEnd('/') ?? "http://localhost:3000";

    /// <summary>Where the MCP server tells a client to look, in its 401 (RFC 9728).</summary>
    public static string ResourceMetadataUrl(HttpRequest request) =>
        $"{request.Scheme}://{request.Host}{request.PathBase}/.well-known/oauth-protected-resource/api/mcp";

    // ---- Discovery ----

    [HttpGet("/.well-known/oauth-protected-resource")]
    [HttpGet("/.well-known/oauth-protected-resource/api/mcp")]
    public IActionResult ProtectedResource() => Ok(new
    {
        resource = McpResource,
        authorization_servers = new[] { Issuer },
        scopes_supported = new[] { Scope },
        bearer_methods_supported = new[] { "header" },
        resource_name = "Vexta",
    });

    [HttpGet("/.well-known/oauth-authorization-server")]
    [HttpGet("/.well-known/openid-configuration")]
    public IActionResult AuthorizationServer() => Ok(new
    {
        issuer = Issuer,
        authorization_endpoint = $"{Issuer}/oauth/authorize",
        token_endpoint = $"{Issuer}/oauth/token",
        registration_endpoint = $"{Issuer}/oauth/register",
        scopes_supported = new[] { Scope },
        response_types_supported = new[] { "code" },
        response_modes_supported = new[] { "query" },
        grant_types_supported = new[] { "authorization_code" },
        token_endpoint_auth_methods_supported = new[] { "none" },
        code_challenge_methods_supported = new[] { "S256" },
        client_id_metadata_document_supported = true,
    });

    // ---- Dynamic client registration (RFC 7591) ----

    public record RegisterRequest(
        [property: JsonPropertyName("client_name")] string? ClientName,
        [property: JsonPropertyName("redirect_uris")] List<string>? RedirectUris);

    [HttpPost("/oauth/register")]
    [EnableRateLimiting(RateLimitPolicy)]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken ct)
    {
        var uris = (request.RedirectUris ?? []).Select(u => u?.Trim() ?? "").Where(u => u.Length > 0).Distinct().ToList();
        if (uris.Count == 0 || uris.Count > 10 || uris.Any(u => !IsAcceptableRedirect(u)))
        {
            return BadRequest(new
            {
                error = "invalid_redirect_uri",
                error_description = "Des adresses de retour HTTPS (ou locales) sont requises, dix au plus.",
            });
        }

        var name = request.ClientName?.Trim();
        if (string.IsNullOrEmpty(name)) name = new Uri(uris[0]).Host;
        if (name.Length > 100) name = name[..100];

        var client = new OAuthClient
        {
            ClientId = ClientIdStart + Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant(),
            Name = name,
            RedirectUris = uris,
        };
        db.OAuthClients.Add(client);
        await db.SaveChangesAsync(ct);

        return StatusCode(StatusCodes.Status201Created, new
        {
            client_id = client.ClientId,
            client_id_issued_at = client.CreatedAt.ToUnixTimeSeconds(),
            client_name = client.Name,
            redirect_uris = client.RedirectUris,
            grant_types = new[] { "authorization_code" },
            response_types = new[] { "code" },
            token_endpoint_auth_method = "none",
        });
    }

    /// <summary>HTTPS, or plain HTTP to this very machine (a desktop client listening for the answer).</summary>
    public static bool IsAcceptableRedirect(string uri) =>
        uri.Length <= 500
        && Uri.TryCreate(uri, UriKind.Absolute, out var parsed)
        && string.IsNullOrEmpty(parsed.Fragment)
        && (parsed.Scheme == Uri.UriSchemeHttps || (parsed.Scheme == Uri.UriSchemeHttp && parsed.IsLoopback));

    // ---- Authorization ----

    /// <summary>
    /// Checks what can be checked without the person, then hands over to the consent page on
    /// the web app, which has the session. A client or redirect address that does not hold up is
    /// answered here and never redirected: sending an error to an address nobody vouched for is
    /// how an open redirect starts.
    /// </summary>
    [HttpGet("/oauth/authorize")]
    public async Task<IActionResult> Authorize(CancellationToken ct)
    {
        var query = Request.Query;
        var client = await clients.FindAsync(query["client_id"], ct);
        var redirectUri = query["redirect_uri"].ToString();
        if (client is null) return Problem("Application inconnue : elle n'est pas enregistrée auprès de Vexta.");
        if (string.IsNullOrEmpty(redirectUri) || !client.Allows(redirectUri))
            return Problem("L'adresse de retour ne fait pas partie de celles que l'application a déclarées.");

        string? error = null;
        if (query["response_type"] != "code") error = "unsupported_response_type";
        else if (string.IsNullOrEmpty(query["code_challenge"]) || query["code_challenge_method"] != "S256") error = "invalid_request";

        if (error is not null)
            return Redirect(WithQuery(redirectUri, ("error", error), ("state", query["state"].ToString())));

        return Redirect($"{FrontendUrl}/autoriser{Request.QueryString}");
    }

    private ContentResult Problem(string message) => new()
    {
        StatusCode = StatusCodes.Status400BadRequest,
        ContentType = "text/plain; charset=utf-8",
        Content = $"Connexion impossible. {message}",
    };

    public static string WithQuery(string uri, params (string Key, string? Value)[] values)
    {
        var builder = new StringBuilder(uri);
        var separator = uri.Contains('?') ? '&' : '?';
        foreach (var (key, value) in values)
        {
            if (string.IsNullOrEmpty(value)) continue;
            builder.Append(separator).Append(Uri.EscapeDataString(key)).Append('=').Append(Uri.EscapeDataString(value));
            separator = '&';
        }
        return builder.ToString();
    }

    // ---- Token ----

    [HttpPost("/oauth/token")]
    [Consumes("application/x-www-form-urlencoded")]
    public async Task<IActionResult> Token(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        var form = await Request.ReadFormAsync(ct);

        if (form["grant_type"] != "authorization_code")
            return TokenError("unsupported_grant_type", "Seul authorization_code est pris en charge.");

        var code = form["code"].ToString();
        var verifier = form["code_verifier"].ToString();
        if (code.Length == 0 || verifier.Length is < 43 or > 128)
            return TokenError("invalid_request", "Le code et son code_verifier sont requis.");

        var hash = McpKeysController.Hash(code);
        var grant = await db.OAuthAuthorizationCodes.FirstOrDefaultAsync(c => c.CodeHash == hash, ct);
        var now = DateTimeOffset.UtcNow;

        if (grant is null || grant.UsedAt is not null || grant.ExpiresAt < now)
        {
            // A code shown twice is a code somebody else may have: whatever the first use gave is
            // taken back (RFC 6749 §4.1.2).
            if (grant?.UsedAt is not null) await RevokeKeysFromAsync(grant, ct);
            return TokenError("invalid_grant", "Ce code est expiré ou déjà utilisé.");
        }

        if (form["client_id"] != grant.ClientId || form["redirect_uri"] != grant.RedirectUri)
            return TokenError("invalid_grant", "Ce code a été donné à une autre application ou une autre adresse.");

        var resource = form["resource"].ToString();
        if (resource.Length > 0 && grant.Resource is not null && resource.TrimEnd('/') != grant.Resource.TrimEnd('/'))
            return TokenError("invalid_target", "Ce code n'est pas pour ce serveur.");

        var challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(challenge), Encoding.ASCII.GetBytes(grant.CodeChallenge)))
            return TokenError("invalid_grant", "Le code_verifier ne correspond pas.");

        grant.UsedAt = now;

        var secret = McpKeysController.KeyStart + Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        db.McpKeys.Add(new McpKey
        {
            TenantId = grant.TenantId,
            UserId = grant.UserId,
            Name = grant.ClientName,
            Prefix = secret[..12],
            KeyHash = McpKeysController.Hash(secret),
            CanWrite = grant.CanWrite,
            OAuthClientId = grant.ClientId,
            CreatedAt = now,
        });
        await db.SaveChangesAsync(ct);

        logger.LogInformation("OAuth access given to {Client} for company {TenantId} by user {UserId}",
            grant.ClientName, grant.TenantId, grant.UserId);

        return Ok(new
        {
            access_token = secret,
            token_type = "Bearer",
            scope = grant.Scope ?? Scope,
        });
    }

    private async Task RevokeKeysFromAsync(OAuthAuthorizationCode grant, CancellationToken ct)
    {
        var keys = await db.McpKeys.IgnoreQueryFilters()
            .Where(k => k.TenantId == grant.TenantId && k.UserId == grant.UserId
                && k.OAuthClientId == grant.ClientId && k.RevokedAt == null
                && k.CreatedAt >= grant.CreatedAt && k.CreatedAt <= grant.ExpiresAt)
            .ToListAsync(ct);
        foreach (var key in keys) key.RevokedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    private BadRequestObjectResult TokenError(string error, string description) =>
        BadRequest(new { error, error_description = description });

    public static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
