namespace Vexta.Api.Domain;

/// <summary>
/// The terms of use a company must accept to use Vexta, by version.
///
/// The text itself lives with the web app (web/src/lib/terms.ts), and both carry the same
/// version string. Changing the terms means a new version here and there: every company is then
/// asked to accept again before going on, and the record of who accepted what stays.
/// </summary>
public static class TermsOfService
{
    /// <summary>The version in force. Bump it whenever the text changes in substance.</summary>
    public const string CurrentVersion = "2026-11-29.2";
}

/// <summary>
/// One acceptance of the terms: which company, by whom, which version, when, from where.
/// Never edited or deleted — it is the proof, should there ever be a dispute.
/// </summary>
public class TermsAcceptance
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid TenantId { get; set; }
    public Guid UserId { get; set; }

    public required string Version { get; set; }
    public DateTimeOffset AcceptedAt { get; set; } = DateTimeOffset.UtcNow;

    /// <summary>The address the acceptance came from, as the server saw it.</summary>
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }

    /// <summary>The name and courriel of the person, copied: the account may change or go.</summary>
    public string? AcceptedByName { get; set; }
    public string? AcceptedByEmail { get; set; }
}
