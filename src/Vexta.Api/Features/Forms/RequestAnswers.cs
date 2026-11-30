using System.Text.Json;

namespace Vexta.Api.Features.Forms;

/// <summary>
/// An asset described in an « Actif du client » answer rather than picked from the list: what
/// somebody without the asset on file types in. Sent as a small JSON object in the answer's
/// value, and filed as a real asset on the client's record once the request is down.
/// </summary>
public record NewAsset(string? Label, string? Make, string? Model, int? Year, string? SerialNumber)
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
        if (string.IsNullOrWhiteSpace(Label)) return "le nom de l'actif est obligatoire.";
        if (Label.Trim().Length > 200) return "le nom de l'actif est trop long.";
        if ((Make?.Length ?? 0) > 100 || (Model?.Length ?? 0) > 100 || (SerialNumber?.Length ?? 0) > 100)
            return "une des précisions de l'actif est trop longue.";
        if (Year is < 1900 or > 2200) return "l'année de l'actif n'en est pas une.";
        return null;
    }

    /// <summary>How the answer reads in Réponses and on the quote: « Ford F-150 2019 ».</summary>
    public string Text() => string.Join(" ", new[] { Label?.Trim(), Make?.Trim(), Model?.Trim(), Year?.ToString() }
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
