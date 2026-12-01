namespace Vexta.Api.Domain;

/// <summary>
/// Someone who works for the tenant. The record exists whether or not they can sign in: a
/// journalier on the payroll is on file here without ever consuming a seat. Access is granted
/// separately, by linking <see cref="UserId"/>, and that link is what the plan's seat limit counts.
/// </summary>
public class Employee : IInvitable
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid TenantId { get; set; }
    public Tenant? Tenant { get; set; }

    public required string FirstName { get; set; }
    public required string LastName { get; set; }

    /// <summary>
    /// Unique within the tenant. Becomes the sign-in name the moment access is granted, which is
    /// why it is required even for an employee who will never log in — granting access later
    /// must not have to go back and ask for it.
    /// </summary>
    public required string Email { get; set; }

    public string? JobTitle { get; set; }
    public string? Phone { get; set; }

    /// <summary>Date de naissance: for the age a permit or an insurance asks about, and nothing else.</summary>
    public DateOnly? BirthDate { get; set; }

    /// <summary>
    /// The CV the company keeps for somebody who has not written their own: the same fields as a
    /// person's CV in their space, saved as the form sends them. Once the person has their own,
    /// theirs is the one shown, and this one stays behind.
    /// </summary>
    public string? CvJson { get; set; }
    public DateTimeOffset? CvUpdatedAt { get; set; }

    /// <summary>When the company last asked the person to fill in their CV themselves.</summary>
    public DateTimeOffset? CvRequestedAt { get; set; }

    /// <summary>
    /// Whether they still work here. An inactive employee keeps their record — their hours,
    /// their file, their history — but the company leaves their space switcher and they can no
    /// longer enter it. Separate from revoking the access: somebody laid off for the winter is
    /// inactive, not erased, and comes back in the spring with the same account.
    /// </summary>
    public bool IsActive { get; set; } = true;

    /// <summary>
    /// What they may do once they can sign in: Administrateur, Chargé de projet or Employé.
    ///
    /// Kept here rather than only on the membership so the owner can decide it while the person
    /// is still just a name on a list, and so the staff page can show it without reading a
    /// membership that may not exist. Granting an access copies it onto the membership, which is
    /// what the token is signed from — so this row is the intent and the membership is the fact.
    /// </summary>
    public UserRole Role { get; set; } = UserRole.TenantUser;

    /// <summary>
    /// A role the company made (Paramètres › Employés et rôles). When set, <see cref="Role"/> is
    /// its base and the menu shows its views.
    /// </summary>
    public Guid? TenantRoleId { get; set; }
    public TenantRole? TenantRole { get; set; }

    /// <summary>
    /// The sign-in account, or null when the employee is only on file. Revoking access deletes
    /// the account and clears this, which frees the seat; the employee record stays untouched.
    /// </summary>
    public Guid? UserId { get; set; }

    /// <summary>
    /// The code typed on a time clock, hashed with the company's id. Set by an administrator in
    /// the employee's file; unique within the company, so a code names one person.
    /// </summary>
    public string? ClockPinHash { get; set; }
    public ApplicationUser? User { get; set; }

    /// <summary>
    /// SHA-256 of the invitation token, never the token itself: a leaked database must not hand
    /// out working sign-up links. The raw token is shown once, when it is issued.
    /// </summary>
    public string? InvitationTokenHash { get; set; }
    public DateTimeOffset? InvitationExpiresAt { get; set; }

    /// <summary>When the invitation email actually left. Null when Mailgun is not configured.</summary>
    public DateTimeOffset? InvitationSentAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<Team> Teams { get; set; } = [];

    public string FullName => $"{FirstName} {LastName}".Trim();

    /// <summary>
    /// True while the invitation is still usable. An expired one is not an error: the admin
    /// resends it, which issues a fresh token and invalidates the old one.
    /// </summary>
    public bool HasPendingInvitation(DateTimeOffset now) =>
        InvitationTokenHash is not null && InvitationExpiresAt > now;
}
