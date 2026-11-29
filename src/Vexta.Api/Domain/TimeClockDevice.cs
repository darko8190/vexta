namespace Vexta.Api.Domain;

/// <summary>
/// A tablet or a computer left at a place — the shop, the site trailer — where employees sign
/// in with their own code instead of a password. Opened once with a key from Paramètres; the
/// key stays on the device, hashed here.
/// </summary>
public class TimeClockDevice
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public required string Name { get; set; }

    /// <summary>Where it stands: « Atelier », « Roulotte du chantier Laval ».</summary>
    public string? Location { get; set; }

    /// <summary>Minutes without a touch before the employee on it is signed out.</summary>
    public int InactivityMinutes { get; set; } = 2;

    public bool IsActive { get; set; } = true;

    /// <summary>SHA-256 of the key the device holds. The key itself is shown once.</summary>
    public string KeyHash { get; set; } = "";

    /// <summary>Wrong codes in a row; past a few, the device waits before taking another.</summary>
    public int FailedAttempts { get; set; }
    public DateTimeOffset? LockedUntil { get; set; }

    public DateTimeOffset? LastUsedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
