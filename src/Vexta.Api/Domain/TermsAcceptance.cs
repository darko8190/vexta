using Microsoft.EntityFrameworkCore;

namespace Vexta.Api.Domain;

/// <summary>
/// The terms of use a company must accept to use Vexta, by version.
///
/// The super admin writes and publishes them (Admin › Conditions); each publication is a
/// <see cref="TermsDocument"/>. Until the first one, the text built into the web app
/// (web/src/lib/terms.ts) is in force, under <see cref="BuiltInVersion"/>.
/// </summary>
public static class TermsOfService
{
    /// <summary>The version of the built-in text. Must equal TERMS_VERSION in web/src/lib/terms.ts.</summary>
    public const string BuiltInVersion = "2026-12-03.1";

    /// <summary>The version in force: the last one published, or the built-in one.</summary>
    public static async Task<string> CurrentVersionAsync(Data.VextaDbContext db, CancellationToken ct) =>
        await db.TermsDocuments.AsNoTracking()
            .OrderByDescending(d => d.PublishedAt)
            .Select(d => d.Version)
            .FirstOrDefaultAsync(ct)
        ?? BuiltInVersion;
}

/// <summary>
/// One published text of the terms. The latest is in force. A new version makes every company
/// accept again; a correction rewrites the latest in place and keeps its version.
/// </summary>
public class TermsDocument
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>"2026-12-04.1": the day, then the count that day.</summary>
    public required string Version { get; set; }

    /// <summary>The sections, as JSON: [{ "title": "...", "paragraphs": ["..."] }].</summary>
    public required string SectionsJson { get; set; }

    public DateTimeOffset PublishedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public string? PublishedByName { get; set; }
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
