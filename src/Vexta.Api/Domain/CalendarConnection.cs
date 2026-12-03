namespace Vexta.Api.Domain;

public enum CalendarProvider
{
    Google = 0,
    Microsoft = 1,
}

/// <summary>
/// A person's own Google or Outlook calendar, linked to their Vexta account so their shifts
/// appear in it.
///
/// Belongs to the person, not to a company: somebody who works for two companies on Vexta has
/// one calendar, and both companies' shifts go into it. Hence no tenant and no query filter;
/// every read is by the signed-in user's own id.
///
/// Only the refresh token is kept, encrypted. The access token it buys lasts an hour and is
/// asked for again at each sync rather than stored.
/// </summary>
public class CalendarConnection
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }
    public ApplicationUser? User { get; set; }

    public CalendarProvider Provider { get; set; }

    /// <summary>The account it writes to, as the provider names it: shown so nobody wonders which.</summary>
    public string? AccountEmail { get; set; }

    public required string EncryptedRefreshToken { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? LastSyncedAt { get; set; }

    /// <summary>Why the last sync failed, in words a person can act on. Null when it worked.</summary>
    public string? LastError { get; set; }

    public List<CalendarEventLink> Events { get; set; } = [];
}

/// <summary>
/// One shift as it was written into one calendar: the provider's id for the event, and a
/// fingerprint of what it said, so a shift that has not changed is not written again.
/// </summary>
public class CalendarEventLink
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ConnectionId { get; set; }
    public CalendarConnection? Connection { get; set; }

    /// <summary>The shift. No foreign key: a shift deleted in Vexta must still be found here, to be removed from the calendar.</summary>
    public Guid ShiftId { get; set; }

    public required string ExternalId { get; set; }
    public required string Fingerprint { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
