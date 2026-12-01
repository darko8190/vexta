using System.Text.Json;

namespace Vexta.Api.Features.Forms;

/// <summary>One answer to a question only its kind asks: « Logements : 6 ».</summary>
public record NewAssetDetail(string? Label, string? Value);

/// <summary>
/// An asset described in an « Actif du client » answer rather than picked from the list: the same
/// questions as « Ajouter un actif » in a person's own space — the kind first, then what that kind
/// asks. Sent as a small JSON object in the answer's value, and filed as a real asset on the
/// client's record once the request is down.
/// </summary>
public record NewAsset(
    string? Label, string? Make, string? Model, int? Year, string? SerialNumber,
    string? TypeName = null, string? Reference = null, decimal? Usage = null, string? UsageUnit = null,
    IReadOnlyList<NewAssetDetail>? Details = null, string? Notes = null)
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    /// <summary>The description in an answer, or null when the answer is not one.</summary>
    public static NewAsset? Read(string? answer)
    {
        if (string.IsNullOrWhiteSpace(answer) || !answer.TrimStart().StartsWith('{')) return null;
        try
        {
            return JsonSerializer.Deserialize<NewAsset>(answer, Options);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public string? Problem()
    {
        if (string.IsNullOrWhiteSpace(TypeName)) return "choisissez le type d'actif.";
        if (TypeName.Trim().Length > 100) return "le type d'actif est trop long.";
        if (string.IsNullOrWhiteSpace(Label)) return "le nom de l'actif est obligatoire.";
        if (Label.Trim().Length > 200) return "le nom de l'actif est trop long.";
        if ((Make?.Length ?? 0) > 100 || (Model?.Length ?? 0) > 100 || (SerialNumber?.Length ?? 0) > 100
            || (Reference?.Length ?? 0) > 100 || (UsageUnit?.Length ?? 0) > 20)
            return "une des précisions de l'actif est trop longue.";
        if (Year is < 1900 or > 2200) return "l'année de l'actif n'en est pas une.";
        if (Usage is < 0) return "l'utilisation de l'actif ne peut pas être négative.";
        if ((Details?.Count ?? 0) > 20 || (Notes?.Length ?? 0) > 1500) return "la description de l'actif est trop longue.";
        return null;
    }

    /// <summary>
    /// The notes the company reads: what only this kind asks, then the person's own notes.
    /// </summary>
    public string? NotesText()
    {
        var lines = (Details ?? [])
            .Where(d => !string.IsNullOrWhiteSpace(d.Label) && !string.IsNullOrWhiteSpace(d.Value))
            .Select(d => $"{d.Label!.Trim()} : {d.Value!.Trim()}")
            .ToList();
        if (!string.IsNullOrWhiteSpace(Notes)) lines.Add(Notes.Trim());
        return lines.Count == 0 ? null : string.Join("\n", lines);
    }

    /// <summary>How the answer reads in Réponses and on the quote: « Camion (Voiture) Ford F-150 2019 ».</summary>
    public string Text() => string.Join(" ", new[]
        {
            Label?.Trim(), string.IsNullOrWhiteSpace(TypeName) ? null : $"({TypeName.Trim()})",
            Make?.Trim(), Model?.Trim(), Year?.ToString()
        }
        .Where(part => !string.IsNullOrWhiteSpace(part)));
}

/// <summary>What a quote request is about, read from an « Objet de la demande » answer.</summary>
public record RequestSubject(bool Asset, bool Address)
{
    public const string AssetValue = "Actif";
    public const string AddressValue = "Adresse";

    public static RequestSubject? Read(string? answer)
    {
        if (string.IsNullOrWhiteSpace(answer)) return null;
        var parts = answer.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Any(p => !p.Equals(AssetValue, StringComparison.OrdinalIgnoreCase)
                           && !p.Equals(AddressValue, StringComparison.OrdinalIgnoreCase))) return null;
        return new RequestSubject(
            parts.Contains(AssetValue, StringComparer.OrdinalIgnoreCase),
            parts.Contains(AddressValue, StringComparer.OrdinalIgnoreCase));
    }
}
