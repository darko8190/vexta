using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Auth;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Mcp;

/// <summary>
/// Vexta as an MCP server, for an outside system holding one of the company's keys.
///
/// It offers one tool, the assistant's own: calling Vexta's API as the person who made the key.
/// Every rule — the company's walls, the role, the validation, no deletes, no writes unless the
/// key allows them — is the API's, applied the same way as on screen, because the call goes
/// through the same door.
///
/// The transport is MCP's « Streamable HTTP » in its simplest form: one JSON-RPC message per
/// POST, answered with one JSON body. No session and no server-sent stream — Vexta never speaks
/// first, so there is nothing to stream.
/// </summary>
[ApiController]
[Route("api/mcp")]
[AllowAnonymous]
public class McpController(
    VextaDbContext db,
    ITokenService tokens,
    IHttpClientFactory httpClientFactory,
    IServer server,
    IFeatureService features,
    EndpointDataSource endpoints,
    ILogger<McpController> logger) : ControllerBase
{
    /// <summary>
    /// The routes, as their own tool. The assistant inside Vexta reads them in its instructions;
    /// an outside assistant does not see those, and left alone it guesses English names
    /// (api/job-postings) for routes that are French (api/offres-emplois) and gets 404s.
    /// </summary>
    private const string RoutesTool = "lister_routes";

    /// <summary>
    /// What one route expects: its methods, its query parameters, the body's fields with their
    /// types, which are needed and the values an enumeration allows, and an example. Read off the
    /// controllers, so it is the truth rather than somebody's notes about it.
    /// </summary>
    private const string DescribeTool = "decrire_route";

    private const string LatestProtocol = "2025-06-18";
    private static readonly string[] KnownProtocols = ["2025-06-18", "2025-03-26", "2024-11-05"];

    /// <summary>No stream to open: said in the way the transport expects.</summary>
    [HttpGet]
    [HttpGet("{secret}")]
    public IActionResult Stream() => StatusCode(StatusCodes.Status405MethodNotAllowed);

    [HttpPost]
    public Task<IActionResult> Post(CancellationToken ct) => HandleRequestAsync(null, ct);

    /// <summary>
    /// The same server with the key in the address, for the assistants that cannot send an
    /// Authorization header — ChatGPT's connectors among them, set to « Aucune authentification ».
    /// The address is then the secret, and is shown and revoked like the key it carries.
    /// </summary>
    [HttpPost("{secret}")]
    public Task<IActionResult> PostWithKeyInPath(string secret, CancellationToken ct) => HandleRequestAsync(secret, ct);

    private async Task<IActionResult> HandleRequestAsync(string? pathSecret, CancellationToken ct)
    {
        var key = await AuthenticateAsync(pathSecret, ct);
        if (key is null)
        {
            // Where to find how to sign in (RFC 9728): what lets Claude, ChatGPT and the others
            // offer « Se connecter » with only this address to go on.
            Response.Headers.WWWAuthenticate =
                $"Bearer resource_metadata=\"{Vexta.Api.Features.OAuth.OAuthController.ResourceMetadataUrl(Request)}\", scope=\"{Vexta.Api.Features.OAuth.OAuthController.Scope}\"";
            return Unauthorized(new { message = "Clé MCP absente, invalide ou révoquée." });
        }

        JsonNode? message;
        try
        {
            message = await JsonNode.ParseAsync(Request.Body, cancellationToken: ct);
        }
        catch (JsonException)
        {
            return Ok(Error(null, -32700, "JSON invalide."));
        }

        if (message is JsonArray batch)
        {
            var answers = new JsonArray();
            foreach (var item in batch)
            {
                if (item is JsonObject single && await HandleAsync(single, key, ct) is { } answer) answers.Add(answer);
            }
            return answers.Count == 0 ? Accepted() : Ok(answers);
        }

        if (message is not JsonObject request) return Ok(Error(null, -32600, "Requête JSON-RPC attendue."));

        var reply = await HandleAsync(request, key, ct);
        // A notification gets no answer, only the acknowledgement the transport asks for.
        return reply is null ? Accepted() : Ok(reply);
    }

    private async Task<JsonObject?> HandleAsync(JsonObject request, McpKey key, CancellationToken ct)
    {
        var id = request["id"]?.DeepClone();
        var method = request["method"]?.GetValue<string>() ?? "";
        var parameters = request["params"] as JsonObject;

        // Notifications carry no id and want no answer.
        if (id is null) return null;

        switch (method)
        {
            case "initialize":
                var asked = parameters?["protocolVersion"]?.GetValue<string>();
                return Result(id, new JsonObject
                {
                    ["protocolVersion"] = asked is not null && KnownProtocols.Contains(asked) ? asked : LatestProtocol,
                    ["capabilities"] = new JsonObject { ["tools"] = new JsonObject() },
                    ["serverInfo"] = new JsonObject { ["name"] = "vexta", ["version"] = "1.0.0" },
                    ["instructions"] =
                        "Vexta est un logiciel de gestion pour entrepreneurs (clients, projets, soumissions, factures, "
                        + "employés, produits). Les routes sont en français et ne se devinent pas : appelez d'abord "
                        + "lister_routes pour les connaître (avec un filtre : « factures », « clients »…), puis decrire_route "
                        + "pour les champs exacts d'une route (obligatoires, types, valeurs permises, exemple) avant "
                        + "d'écrire. PUT remplace l'enregistrement entier : lisez-le avec GET, changez ce qu'il faut, "
                        + "renvoyez tout ; PATCH n'existe presque nulle part. Un corps auquel manque un champ obligatoire "
                        + "est refusé avant l'envoi ; un champ que la route ne lit pas est signalé dans la réponse, avec "
                        + "les noms reconnus. Les réponses sont le JSON "
                        + "de l'application. L'image d'un produit s'ajoute depuis son adresse https avec POST "
                        + "api/products/{id}/images/importer ({\"url\":\"https://…\",\"isPrimary\":true}) ; tout autre "
                        + "fichier avec POST api/media/importer ({\"url\"} ou {\"base64\",\"nom\"}), qui répond l'id à relier."
                        + " Facture d'un projet : GET api/invoices/draft?projectId=<id> donne le client et les lignes "
                        + "(matériaux, heures, frais) ; renvoyez-les dans POST api/invoices avec issueDate et dueDate. "
                        + "Chaque ligne a un kind : Materiaux, MainDOeuvre, Equipement, FraisSupplementaires, Autre. "
                        + "Envoi : POST api/invoices/{id}/send avec {} prend l'adresse, le sujet et le message habituels. "
                        + "Heures estimées d'un employé : une tâche, POST api/projects/{id}/taches avec assigneeIds et "
                        + "estimatedHours (l'assignation au projet ne porte pas d'heures). Matériau d'un produit : "
                        + "productId et quantity suffisent, le reste vient du produit."
                        + (key.CanWrite ? "" : " Cette clé ne permet que la lecture (GET)."),
                });

            case "ping":
                return Result(id, new JsonObject());

            case "tools/list":
                return Result(id, new JsonObject
                {
                    ["tools"] = new JsonArray
                    {
                        new JsonObject
                        {
                            ["name"] = RoutesTool,
                            ["description"] =
                                "Donne les routes de l'API de Vexta, avec leurs méthodes. À appeler en premier : "
                                + "les routes sont en français (api/offres-emplois, api/candidats, api/factures…) et "
                                + "ne se devinent pas. Les {valeurs} entre accolades sont à remplacer. Le filtre "
                                + "facultatif ne garde que les routes qui contiennent un des mots donnés.",
                            ["inputSchema"] = new JsonObject
                            {
                                ["type"] = "object",
                                ["properties"] = new JsonObject
                                {
                                    ["filtre"] = new JsonObject
                                    {
                                        ["type"] = "string",
                                        ["description"] = "Mots séparés par des espaces, par exemple « invoices factures ».",
                                    },
                                },
                            },
                        },
                        new JsonObject
                        {
                            ["name"] = DescribeTool,
                            ["description"] =
                                "Décrit une route avant de l'appeler : méthodes permises, paramètres de requête, champs "
                                + "du corps JSON avec leur type, ceux qui sont obligatoires, les valeurs permises des "
                                + "listes (enum) et un exemple de corps. Le chemin peut contenir de vrais identifiants.",
                            ["inputSchema"] = new JsonObject
                            {
                                ["type"] = "object",
                                ["properties"] = new JsonObject
                                {
                                    ["chemin"] = new JsonObject
                                    {
                                        ["type"] = "string",
                                        ["description"] = "La route, par exemple api/invoices ou api/projects/<id>/materials.",
                                    },
                                    ["methode"] = new JsonObject
                                    {
                                        ["type"] = "string",
                                        ["enum"] = new JsonArray("GET", "POST", "PUT", "PATCH"),
                                        ["description"] = "Facultatif : seulement cette méthode.",
                                    },
                                },
                                ["required"] = new JsonArray("chemin"),
                            },
                        },
                        new JsonObject
                        {
                            ["name"] = AssistantApiTool.Name,
                            ["description"] = AssistantApiTool.Description
                                + (key.CanWrite ? "" : " Cette clé est en lecture seule : seul GET est permis."),
                            ["inputSchema"] = JsonNode.Parse(AssistantApiTool.Schema().GetRawText()),
                        },
                        new JsonObject
                        {
                            ["name"] = AssistantUploadTool.Name,
                            ["description"] = AssistantUploadTool.Description
                                + (key.CanWrite ? "" : " Cette clé est en lecture seule : le téléversement sera refusé."),
                            ["inputSchema"] = JsonNode.Parse(AssistantUploadTool.Schema().GetRawText()),
                        },
                    },
                });

            case "tools/call":
                var name = parameters?["name"]?.GetValue<string>();
                if (name != AssistantApiTool.Name && name != RoutesTool && name != DescribeTool && name != AssistantUploadTool.Name)
                    return Error(id, -32602, $"Outil inconnu : {name}.");

                var arguments = parameters?["arguments"]?.ToJsonString() ?? "{}";
                var args = parameters?["arguments"] as JsonObject;
                var text = name switch
                {
                    RoutesTool => AssistantApiTool.RouteCatalogue(endpoints, args?["filtre"]?.GetValue<string>()),
                    DescribeTool => DescribeRoute(args),
                    _ => await CallAsync(key, arguments, upload: name == AssistantUploadTool.Name, ct),
                };
                return Result(id, new JsonObject
                {
                    ["content"] = new JsonArray { new JsonObject { ["type"] = "text", ["text"] = text } },
                    ["isError"] = false,
                });

            default:
                return Error(id, -32601, $"Méthode non prise en charge : {method}.");
        }
    }

    private string DescribeRoute(JsonObject? args)
    {
        var path = (args?["chemin"]?.GetValue<string>() ?? "").Trim().TrimStart('/');
        if (path.Length == 0) return "Donne le chemin de la route, par exemple api/invoices.";
        if (!path.StartsWith("api/", StringComparison.OrdinalIgnoreCase)) path = "api/" + path;
        var method = args?["methode"]?.GetValue<string>()?.ToUpperInvariant();
        return ApiRouteSchema.Describe(endpoints, path, string.IsNullOrWhiteSpace(method) ? null : method);
    }

    /// <summary>One API call, as the key's owner in the key's company.</summary>
    private async Task<string> CallAsync(McpKey key, string arguments, bool upload, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == key.UserId, ct);
        var membership = await db.TenantMemberships.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(m => m.UserId == key.UserId && m.TenantId == key.TenantId, ct);

        // The person who made the key has left the company: the key goes with their access.
        if (user is null || membership is null || membership.Role == UserRole.Client)
            return "Cette clé n'a plus d'accès : la personne qui l'a créée n'est plus membre de l'entreprise.";

        var http = httpClientFactory.CreateClient("assistant-api");
        http.Timeout = TimeSpan.FromSeconds(60);

        var baseAddress = AssistantApiTool.SelfBaseAddress(server, Request);
        var authorization = $"Bearer {tokens.CreateAccessToken(user, membership)}";

        if (upload)
        {
            var uploader = new AssistantUploadTool(http, baseAddress, authorization, key.CanWrite);
            return await uploader.ExecuteAsync(arguments, ct);
        }

        var tool = new AssistantApiTool(http, baseAddress, authorization, key.CanWrite, logger, endpoints);
        return await tool.ExecuteAsync(arguments, ct);
    }

    private async Task<McpKey?> AuthenticateAsync(string? pathSecret, CancellationToken ct)
    {
        var header = Request.Headers.Authorization.ToString();
        var secret = header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) ? header[7..].Trim() : pathSecret?.Trim();
        if (secret is null || !secret.StartsWith(McpKeysController.KeyStart, StringComparison.Ordinal)) return null;

        var hash = McpKeysController.Hash(secret);
        var key = await db.McpKeys.IgnoreQueryFilters().FirstOrDefaultAsync(k => k.KeyHash == hash && k.RevokedAt == null, ct);
        if (key is null) return null;

        // The plan decides: a key made before the feature was taken off still stops working.
        if (!await features.IsEnabledAsync(FeatureKeys.Mcp, key.TenantId, ct)) return null;

        // A company that is no longer paying is closed to its integrations as to its people.
        var now = DateTimeOffset.UtcNow;
        var open = await db.Tenants.IgnoreQueryFilters().AnyAsync(t => t.Id == key.TenantId
            && (t.SubscriptionStatus == TenantSubscriptionStatus.Active
                || (t.SubscriptionStatus == TenantSubscriptionStatus.Trialing && t.TrialEndsAt > now)), ct);
        if (!open) return null;

        // At most once a minute, so a busy integration is not a write per call.
        if (key.LastUsedAt is null || now - key.LastUsedAt > TimeSpan.FromMinutes(1))
        {
            key.LastUsedAt = now;
            await db.SaveChangesAsync(ct);
        }

        return key;
    }

    private static JsonObject Result(JsonNode id, JsonObject result) =>
        new() { ["jsonrpc"] = "2.0", ["id"] = id, ["result"] = result };

    private static JsonObject Error(JsonNode? id, int code, string message) =>
        new() { ["jsonrpc"] = "2.0", ["id"] = id, ["error"] = new JsonObject { ["code"] = code, ["message"] = message } };
}
