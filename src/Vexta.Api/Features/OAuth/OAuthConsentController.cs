using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Common;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Features.Mcp;
using Vexta.Api.Services;

namespace Vexta.Api.Features.OAuth;

public record OAuthRequestDto(string ClientName, string RedirectHost, bool Included, string CompanyName);

public record OAuthDecisionRequest(
    string? ClientId,
    string? RedirectUri,
    string? CodeChallenge,
    string? CodeChallengeMethod,
    string? State,
    string? Scope,
    string? Resource,
    bool Approve,
    bool CanWrite);

public record OAuthDecisionDto(string RedirectUrl);

/// <summary>
/// The consent page's side of the OAuth flow (« Autoriser Claude à accéder à Vexta ? »), for the
/// signed-in person, in the company they are in. The same people and the same plan as the MCP
/// keys — the access given is one.
/// </summary>
[ApiController]
[Route("api/oauth")]
[Authorize(Roles = Roles.Managers)]
[StaffOnly]
[RequireBusinessTenant]
public class OAuthConsentController(
    VextaDbContext db,
    ICurrentUserService currentUser,
    IFeatureService features,
    OAuthClientResolver clients) : ControllerBase
{
    [HttpGet("demande")]
    public async Task<ActionResult<OAuthRequestDto>> Describe([FromQuery(Name = "client_id")] string? clientId,
        [FromQuery(Name = "redirect_uri")] string? redirectUri, CancellationToken ct)
    {
        var client = await clients.FindAsync(clientId, ct);
        if (client is null || string.IsNullOrEmpty(redirectUri) || !client.Allows(redirectUri))
            return BadRequest(new { message = "Cette demande de connexion n'est pas valide : l'application ou son adresse de retour est inconnue." });

        var company = await db.Tenants.Where(t => t.Id == currentUser.TenantId).Select(t => t.Name).FirstOrDefaultAsync(ct) ?? "";
        return Ok(new OAuthRequestDto(client.Name, new Uri(redirectUri).Host, await features.IsEnabledAsync(FeatureKeys.Mcp, ct), company));
    }

    [HttpPost("decision")]
    public async Task<ActionResult<OAuthDecisionDto>> Decide(OAuthDecisionRequest request, CancellationToken ct)
    {
        var client = await clients.FindAsync(request.ClientId, ct);
        var redirectUri = request.RedirectUri ?? "";
        if (client is null || !client.Allows(redirectUri))
            return BadRequest(new { message = "Cette demande de connexion n'est pas valide : l'application ou son adresse de retour est inconnue." });

        if (!request.Approve)
            return Ok(new OAuthDecisionDto(OAuthController.WithQuery(redirectUri, ("error", "access_denied"), ("state", request.State))));

        if (!await features.IsEnabledAsync(FeatureKeys.Mcp, ct))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "La connexion d'un assistant IA (MCP) ne fait pas partie de votre forfait." });

        if (request.CodeChallengeMethod != "S256" || string.IsNullOrEmpty(request.CodeChallenge) || request.CodeChallenge.Length > 128)
            return BadRequest(new { message = "La demande de l'application est incomplète (PKCE)." });

        if (currentUser.UserId is not { } userId || currentUser.TenantId is not { } tenantId) return Forbid();

        var code = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var now = DateTimeOffset.UtcNow;
        db.OAuthAuthorizationCodes.Add(new OAuthAuthorizationCode
        {
            TenantId = tenantId,
            UserId = userId,
            CodeHash = McpKeysController.Hash(code),
            ClientId = client.ClientId,
            ClientName = client.Name,
            RedirectUri = redirectUri,
            CodeChallenge = request.CodeChallenge,
            Resource = string.IsNullOrWhiteSpace(request.Resource) ? null : request.Resource.Trim()[..Math.Min(500, request.Resource.Trim().Length)],
            Scope = string.IsNullOrWhiteSpace(request.Scope) ? null : request.Scope.Trim()[..Math.Min(200, request.Scope.Trim().Length)],
            CanWrite = request.CanWrite,
            CreatedAt = now,
            ExpiresAt = now + OAuthController.CodeLifetime,
        });

        // Codes nobody traded are of no use to anyone: cleared as new ones are made.
        await db.OAuthAuthorizationCodes.Where(c => c.ExpiresAt < now.AddDays(-1)).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);

        // No « iss » parameter: this call arrives through the web app's proxy, so the host seen
        // here is the internal one, not the issuer the client discovered.
        return Ok(new OAuthDecisionDto(OAuthController.WithQuery(redirectUri, ("code", code), ("state", request.State))));
    }
}
