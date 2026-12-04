namespace Vexta.Api.Domain;

/// <summary>
/// An assistant (Claude, ChatGPT…) that registered itself to connect to Vexta's MCP server by
/// OAuth, through dynamic client registration. Clients that identify themselves by the address
/// of a metadata document instead are not stored: that document is read when they come.
/// </summary>
public class OAuthClient
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>What the client sends as client_id: « vxc_ » and 32 hex characters.</summary>
    public required string ClientId { get; set; }

    /// <summary>The name it gave, shown on the page that asks for consent.</summary>
    public required string Name { get; set; }

    /// <summary>The only addresses a code may be sent back to.</summary>
    public List<string> RedirectUris { get; set; } = [];

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// A one-time code handed to an assistant after somebody allowed it on the consent page, traded
/// for its access within five minutes. Only its hash is kept.
/// </summary>
public class OAuthAuthorizationCode
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public Guid UserId { get; set; }

    /// <summary>SHA-256 of the code, hex.</summary>
    public required string CodeHash { get; set; }

    public required string ClientId { get; set; }
    public required string ClientName { get; set; }
    public required string RedirectUri { get; set; }

    /// <summary>PKCE, S256: the code is only good with the verifier behind it.</summary>
    public required string CodeChallenge { get; set; }

    /// <summary>The MCP server the access is for, when the client named it.</summary>
    public string? Resource { get; set; }

    public string? Scope { get; set; }
    public bool CanWrite { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }
}
