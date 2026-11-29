namespace Vexta.Api.Domain;

/// <summary>
/// A tile somebody added to their own dashboard: a figure, a chart, a picture, a note or a few
/// links. Each person's own, in each space they work in; nobody else sees it.
/// </summary>
public class DashboardWidget
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public Guid UserId { get; set; }

    /// <summary>Statistique, Graphique, Image, Note or Liens.</summary>
    public required string Kind { get; set; }
    public string? Title { get; set; }

    /// <summary>What the kind needs, as JSON written by the screen: the figure chosen, the text, the links.</summary>
    public string Settings { get; set; } = "{}";

    /// <summary>Petit, Moyen or Grand: how many columns it spans.</summary>
    public string Size { get; set; } = "Moyen";

    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
