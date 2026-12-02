using System.Net.Http.Json;
using System.Text.Json;

namespace Vexta.Api.Services;

/// <summary>
/// The MCP tool for files. A shortcut to POST api/media/importer, which does the work: the same
/// import is reachable through appeler_api too, for an assistant that kept an older list of tools.
/// </summary>
public class AssistantUploadTool(HttpClient api, string baseAddress, string authorization, bool canWrite)
{
    public const string Name = "televerser_fichier";

    public const string Description =
        "Ajoute une image ou un PDF à la bibliothèque de Vexta à partir de son adresse https publique (url) "
        + "ou de son contenu en base64, et répond son id. Pour l'image d'un produit, plus simple : "
        + "appeler_api POST api/products/{id}/images/importer avec {\"url\":\"https://…\",\"isPrimary\":true}, "
        + "qui télécharge l'image et l'ajoute au produit en une fois.";

    public static JsonElement Schema() => JsonSerializer.SerializeToElement(new
    {
        type = "object",
        properties = new
        {
            url = new { type = "string", description = "L'adresse https publique de l'image ou du PDF." },
            base64 = new { type = "string", description = "Le contenu du fichier en base64, si vous n'avez pas d'adresse." },
            nom = new { type = "string", description = "Le nom du fichier, par exemple clavier-mecanique.jpg. Facultatif." },
        },
    });

    public async Task<string> ExecuteAsync(string argumentsJson, CancellationToken ct)
    {
        if (!canWrite) return "Refusé. Cette clé est en lecture seule : elle ne peut rien ajouter à la bibliothèque.";

        JsonElement body;
        try
        {
            using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(argumentsJson) ? "{}" : argumentsJson);
            body = document.RootElement.Clone();
        }
        catch (JsonException ex)
        {
            return $"Refusé. Les arguments ne sont pas du JSON valide : {ex.Message}";
        }

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(new Uri(baseAddress), "api/media/importer"));
            request.Headers.TryAddWithoutValidation("Authorization", authorization);
            request.Content = JsonContent.Create(body);
            using var response = await api.SendAsync(request, ct);
            var text = await response.Content.ReadAsStringAsync(ct);
            return response.IsSuccessStatusCode
                ? $"Fichier ajouté à la bibliothèque. Son id est le mediaAssetId à relier.\n{text}"
                : $"HTTP {(int)response.StatusCode}\n{text}";
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return $"Le téléversement n'a pas abouti : {ex.Message}";
        }
    }
}
