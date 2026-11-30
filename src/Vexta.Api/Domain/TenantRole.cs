namespace Vexta.Api.Domain;

/// <summary>
/// A role a company makes for itself, beside the three every company has (Administrateur,
/// Chargé de projet, Employé), which stay as they are.
///
/// Two things are decided on it. Which tabs of the menu its people see -- <see cref="Views"/>,
/// the routes of those tabs -- and what they may create, change and delete in each, which is
/// <see cref="Rights"/>. <see cref="BaseRole"/> follows: Chargé de projet when there is any
/// right, Employé when there is none.
/// </summary>
public class TenantRole
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public required string Name { get; set; }

    /// <summary>TenantUser or ProjectManager. Never TenantAdmin: an administrator is not configured.</summary>
    public UserRole BaseRole { get; set; } = UserRole.TenantUser;

    /// <summary>The menu routes shown: "/clients", "/factures". The person's own tabs are always shown.</summary>
    public List<string> Views { get; set; } = [];

    /// <summary>
    /// What may be done in each view, as "/clients:creer", "/clients:modifier",
    /// "/clients:supprimer". Any right makes the base Chargé de projet; <see
    /// cref="Vexta.Api.Auth.ViewRightsFilter"/> then holds it to these.
    /// </summary>
    public List<string> Rights { get; set; } = [];

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
