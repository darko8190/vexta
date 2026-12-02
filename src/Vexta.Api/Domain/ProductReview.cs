namespace Vexta.Api.Domain;

/// <summary>
/// What a customer thinks of a product on a company's public page: a number of stars, and
/// optionally a title, a few words and some photographs.
///
/// One per person per product. A second visit edits the first rather than adding to it, so the
/// average is one vote per person, not one per click.
///
/// Written by somebody outside the company, so the photographs are not in the company's media
/// library: a stranger's pictures do not belong among the files the company chose to keep. They
/// live in the bucket under their own prefix and leave with the review.
/// </summary>
public class ProductReview
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    /// <summary>The product as it is shown: a variant's review goes on its parent.</summary>
    public Guid ProductId { get; set; }
    public Product? Product { get; set; }

    public Guid UserId { get; set; }
    public ApplicationUser? User { get; set; }

    /// <summary>One to five.</summary>
    public int Rating { get; set; }

    public string? Title { get; set; }
    public string? Body { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<ProductReviewImage> Images { get; set; } = [];
}

/// <summary>One photograph on a review, in the order it was added.</summary>
public class ProductReviewImage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid ReviewId { get; set; }
    public ProductReview? Review { get; set; }

    public required string ObjectKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long SizeBytes { get; set; }

    public int SortOrder { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
