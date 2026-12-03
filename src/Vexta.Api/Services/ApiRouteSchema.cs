using System.Collections;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.AspNetCore.Routing.Template;

namespace Vexta.Api.Services;

/// <summary>
/// What a route of Vexta's own API expects, read off the controllers themselves: the methods it
/// answers, its query parameters, and the body's fields with their types, which ones are needed,
/// and the values an enumeration allows.
///
/// For an assistant driving the API. Read from the code rather than written down, so it is never
/// out of date. It also checks a body before it is sent: System.Text.Json drops a field it does
/// not know without a word, so an assistant that wrote <c>address</c> where the route reads
/// <c>line1</c> would otherwise get a success that saved nothing, or a 400 that says the address
/// is missing when it plainly sent one.
/// </summary>
public static class ApiRouteSchema
{
    private static readonly NullabilityInfoContext Nullability = new();

    /// <summary>One field of a body, as JSON spells it.</summary>
    private sealed record Field(string Name, Type Type, bool Nullable, bool HasDefault, string? Summary);

    /// <summary>The endpoints a path names, one per method, the most specific pattern first.</summary>
    public static List<RouteEndpoint> Match(EndpointDataSource endpoints, string path)
    {
        path = "/" + path.Split('?', 2)[0].Trim().Trim('/');
        var found = new List<(RouteEndpoint Endpoint, int Literals)>();

        foreach (var endpoint in endpoints.Endpoints.OfType<RouteEndpoint>())
        {
            var pattern = endpoint.RoutePattern;
            if (pattern.RawText is null || !pattern.RawText.TrimStart('/').StartsWith("api/", StringComparison.OrdinalIgnoreCase)) continue;

            var values = new RouteValueDictionary();
            var matcher = new TemplateMatcher(new RouteTemplate(pattern), new RouteValueDictionary());
            if (!matcher.TryMatch(path, values)) continue;
            if (!ConstraintsHold(pattern, values)) continue;

            var literals = pattern.PathSegments.Count(s => s.IsSimple && s.Parts[0].IsLiteral);
            found.Add((endpoint, literals));
        }

        // "api/projects/summary" beats "api/projects/{id}" for the same address.
        var best = found.Count == 0 ? 0 : found.Max(f => f.Literals);
        return found.Where(f => f.Literals == best).Select(f => f.Endpoint).ToList();
    }

    /// <summary>The methods a matched path answers, as GET POST PUT PATCH DELETE.</summary>
    public static IReadOnlyList<string> Methods(IEnumerable<RouteEndpoint> matched) =>
        matched.SelectMany(e => e.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods ?? [])
            .Distinct(StringComparer.Ordinal)
            .OrderBy(m => Array.IndexOf(["GET", "POST", "PUT", "PATCH", "DELETE"], m))
            .ToList();

    public static RouteEndpoint? ForMethod(IEnumerable<RouteEndpoint> matched, string method) =>
        matched.FirstOrDefault(e => e.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods.Contains(method) == true);

    /// <summary>The route's whole description, for every method or only the one asked.</summary>
    public static string Describe(EndpointDataSource endpoints, string path, string? method)
    {
        var matched = Match(endpoints, path);
        if (matched.Count == 0)
        {
            return $"Aucune route ne correspond à « {path} ». " + Nearby(endpoints, path);
        }

        var builder = new StringBuilder();
        foreach (var verb in Methods(matched))
        {
            if (verb == "DELETE") continue;
            if (method is not null && !string.Equals(method, verb, StringComparison.OrdinalIgnoreCase)) continue;
            if (ForMethod(matched, verb) is { } endpoint)
            {
                DescribeOne(builder, verb, endpoint);
                builder.AppendLine();
            }
        }

        if (builder.Length == 0)
        {
            return $"La route {Pattern(matched[0])} n'accepte pas {method}. Méthodes permises : "
                + string.Join(", ", Methods(matched).Where(m => m != "DELETE")) + ".";
        }

        return builder.ToString().TrimEnd();
    }

    /// <summary>
    /// What is wrong with a body before it is sent. <c>Problems</c> would make the call fail or
    /// save the wrong thing (a field the route needs is missing, a value is not in its list, an
    /// object where a list goes): the call is not made. <c>Ignored</c> are fields the route does
    /// not read; the call is made, because a record read with GET and sent back carries its id
    /// and dates too, but the answer says which were dropped and which the route knows.
    /// </summary>
    public static (string? Problems, string? Ignored) Check(RouteEndpoint endpoint, JsonElement body)
    {
        var type = BodyType(endpoint);
        if (type is null || IsOpen(type)) return (null, null);

        var problems = new List<string>();
        var ignored = new List<string>();
        CheckValue(type, body, "", problems, ignored, depth: 0);
        return (
            problems.Count == 0 ? null : string.Join("\n", problems.Select(p => "- " + p)),
            ignored.Count == 0 ? null : string.Join("\n", ignored.Select(p => "- " + p)));
    }

    public static string Pattern(RouteEndpoint endpoint) => "/" + endpoint.RoutePattern.RawText!.TrimStart('/');

    /// <summary>Routes that share a word with the one asked, so a wrong guess points somewhere.</summary>
    public static string Nearby(EndpointDataSource endpoints, string path)
    {
        var words = path.Split('?', 2)[0].Split('/', StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w != "api" && !Guid.TryParse(w, out _) && !int.TryParse(w, out _))
            .Select(w => w.ToLowerInvariant())
            .ToList();
        if (words.Count == 0) return "Appelle lister_routes pour la liste.";

        var near = endpoints.Endpoints.OfType<RouteEndpoint>()
            .Select(e => e.RoutePattern.RawText?.TrimStart('/'))
            .Where(p => p is not null && p.StartsWith("api/", StringComparison.OrdinalIgnoreCase))
            .Where(p => words.Any(w => w.Length >= 4 && p!.Contains(w[..Math.Min(w.Length, 6)], StringComparison.OrdinalIgnoreCase)))
            .Distinct()
            .Take(12)
            .ToList();

        return near.Count == 0
            ? "Appelle lister_routes pour la liste."
            : "Routes proches : " + string.Join(", ", near.Select(p => "/" + p)) + ".";
    }

    // ---- Description ----

    private static void DescribeOne(StringBuilder builder, string verb, RouteEndpoint endpoint)
    {
        builder.Append(verb).Append(' ').AppendLine(Pattern(endpoint));

        var routeParams = endpoint.RoutePattern.Parameters.Select(p => p.Name).ToList();
        if (routeParams.Count > 0)
        {
            builder.Append("Dans le chemin : ").AppendLine(string.Join(", ", routeParams.Select(p => "{" + p + "}")));
        }

        var action = endpoint.Metadata.GetMetadata<ControllerActionDescriptor>();
        if (action is null) return;

        var query = action.Parameters
            .Where(p => p.BindingInfo?.BindingSource == BindingSource.Query)
            .Select(p => $"{JsonName(p.BindingInfo?.BinderModelName ?? p.Name)} ({TypeLabel(p.ParameterType)})")
            .ToList();
        if (query.Count > 0)
        {
            builder.Append("Paramètres de requête (facultatifs) : ").AppendLine(string.Join(", ", query));
        }

        var form = action.Parameters.Where(p => p.BindingInfo?.BindingSource == BindingSource.Form
            || p.BindingInfo?.BindingSource == BindingSource.FormFile).ToList();
        if (form.Count > 0)
        {
            builder.AppendLine("Corps : formulaire multipart (envoi de fichier), pas du JSON. Utilise l'outil televerser_fichier ou la route d'import par adresse.");
            return;
        }

        var type = BodyType(endpoint);
        if (type is null)
        {
            if (verb is "POST" or "PUT" or "PATCH") builder.AppendLine("Corps : aucun.");
            return;
        }

        if (IsOpen(type))
        {
            builder.AppendLine("Corps : objet JSON libre.");
            return;
        }

        builder.AppendLine("Corps JSON (« obligatoire » : à fournir ; les autres peuvent être omis ou null) :");
        DescribeFields(builder, type, "  ", depth: 0);
        builder.AppendLine("Exemple :");
        builder.AppendLine(Example(type, 0)?.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        if (verb == "PUT")
        {
            builder.AppendLine("PUT remplace l'enregistrement : envoie tous les champs, y compris ceux qui ne changent pas (lis-le d'abord avec GET).");
        }
    }

    private static void DescribeFields(StringBuilder builder, Type type, string indent, int depth)
    {
        foreach (var field in Fields(type))
        {
            builder.Append(indent).Append("- ").Append(field.Name).Append(" : ").Append(TypeLabel(field.Type));
            if (IsRequired(field)) builder.Append(", obligatoire");
            if (field.Summary is { Length: > 0 } summary) builder.Append(" — ").Append(summary);
            builder.AppendLine();

            var inner = ElementType(field.Type) ?? Underlying(field.Type);
            if (depth < 3 && IsObject(inner))
            {
                DescribeFields(builder, inner, indent + "    ", depth + 1);
            }
        }
    }

    private static JsonNode? Example(Type type, int depth)
    {
        type = Underlying(type);
        if (type == typeof(string)) return "texte";
        if (type == typeof(bool)) return false;
        if (type == typeof(Guid)) return "00000000-0000-0000-0000-000000000000";
        if (type == typeof(DateOnly)) return "2026-12-02";
        if (type == typeof(DateTime) || type == typeof(DateTimeOffset)) return "2026-12-02T09:00:00-05:00";
        if (type == typeof(TimeOnly)) return "09:00:00";
        if (type.IsEnum) return Enum.GetNames(type).FirstOrDefault();
        if (type == typeof(int) || type == typeof(long) || type == typeof(short)) return 1;
        if (type == typeof(decimal) || type == typeof(double) || type == typeof(float)) return 1.5m;
        if (ElementType(type) is { } element) return new JsonArray(Example(element, depth + 1));
        if (IsOpen(type)) return new JsonObject();
        if (depth > 3) return new JsonObject();

        var obj = new JsonObject();
        foreach (var field in Fields(type))
        {
            obj[field.Name] = Example(field.Type, depth + 1);
        }
        return obj;
    }

    // ---- Checking ----

    private static void CheckValue(Type type, JsonElement value, string at, List<string> problems, List<string> ignored, int depth)
    {
        if (value.ValueKind == JsonValueKind.Null || depth > 4) return;
        var inner = Underlying(type);

        if (ElementType(inner) is { } element)
        {
            if (value.ValueKind != JsonValueKind.Array)
            {
                problems.Add($"{Where(at)} doit être une liste ({TypeLabel(type)}).");
                return;
            }
            var index = 0;
            foreach (var item in value.EnumerateArray())
            {
                CheckValue(element, item, $"{at}[{index++}]", problems, ignored, depth + 1);
            }
            return;
        }

        if (inner.IsEnum)
        {
            if (value.ValueKind == JsonValueKind.String
                && !Enum.GetNames(inner).Contains(value.GetString(), StringComparer.OrdinalIgnoreCase))
            {
                problems.Add($"{Where(at)} : « {value.GetString()} » n'est pas permis. Valeurs : {string.Join(", ", Enum.GetNames(inner))}.");
            }
            return;
        }

        if (!IsObject(inner) || IsOpen(inner)) return;

        if (value.ValueKind != JsonValueKind.Object)
        {
            problems.Add($"{Where(at)} doit être un objet.");
            return;
        }

        var fields = Fields(inner);
        var known = fields.ToDictionary(f => f.Name, StringComparer.OrdinalIgnoreCase);
        var unknown = new List<string>();

        foreach (var property in value.EnumerateObject())
        {
            if (known.TryGetValue(property.Name, out var field))
            {
                CheckValue(field.Type, property.Value, Join(at, field.Name), problems, ignored, depth + 1);
            }
            else
            {
                unknown.Add(property.Name);
            }
        }

        if (unknown.Count > 0)
        {
            ignored.Add($"{(at.Length == 0 ? "Champs" : $"Dans {at}, champs")} non lus par la route, donc ignorés : {string.Join(", ", unknown)}. "
                + $"Champs reconnus{(at.Length == 0 ? "" : $" dans {at}")} : {string.Join(", ", fields.Select(f => f.Name))}.");
        }

        foreach (var field in fields.Where(IsRequired))
        {
            var present = value.EnumerateObject().Any(p => string.Equals(p.Name, field.Name, StringComparison.OrdinalIgnoreCase)
                && p.Value.ValueKind != JsonValueKind.Null);
            if (!present)
            {
                problems.Add($"{Join(at, field.Name)} est obligatoire ({TypeLabel(field.Type)}).");
            }
        }
    }

    private static string Where(string at) => at.Length == 0 ? "Le corps" : at;
    private static string Join(string at, string name) => at.Length == 0 ? name : $"{at}.{name}";

    // ---- Types ----

    private static Type? BodyType(RouteEndpoint endpoint)
    {
        var action = endpoint.Metadata.GetMetadata<ControllerActionDescriptor>();
        return action?.Parameters.FirstOrDefault(p => p.BindingInfo?.BindingSource == BindingSource.Body)?.ParameterType;
    }

    /// <summary>
    /// A field the route cannot do without: a reference the code declares non-null, or an id, a
    /// date or a choice from a list (left out, those arrive as all zeros, the year 1 and the first
    /// value), with no default to fall back on.
    /// A number or a yes/no left out is simply zero or no.
    /// </summary>
    private static bool IsRequired(Field field)
    {
        if (field.Nullable || field.HasDefault) return false;
        var type = field.Type;
        if (!type.IsValueType) return true;
        return type.IsEnum || type == typeof(Guid) || type == typeof(DateOnly) || type == typeof(DateTime) || type == typeof(DateTimeOffset);
    }

    private static List<Field> Fields(Type type)
    {
        // A record: its primary constructor is the shape, with the defaults it declares.
        var constructor = type.GetConstructors()
            .OrderByDescending(c => c.GetParameters().Length)
            .FirstOrDefault(c => c.GetParameters().Length > 0);

        var properties = type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.GetIndexParameters().Length == 0)
            .ToList();

        var fields = new List<Field>();
        if (constructor is not null)
        {
            foreach (var parameter in constructor.GetParameters())
            {
                var nullable = Nullable.GetUnderlyingType(parameter.ParameterType) is not null
                    || (!parameter.ParameterType.IsValueType && Nullability.Create(parameter).WriteState != NullabilityState.NotNull);
                fields.Add(new Field(JsonName(parameter.Name!), parameter.ParameterType, nullable, parameter.HasDefaultValue, null));
            }
        }

        // Settable properties the constructor does not take.
        foreach (var property in properties.Where(p => p.CanWrite && p.SetMethod?.IsPublic == true))
        {
            var name = JsonName(property.Name);
            if (fields.Any(f => string.Equals(f.Name, name, StringComparison.OrdinalIgnoreCase))) continue;
            var nullable = Nullable.GetUnderlyingType(property.PropertyType) is not null
                || (!property.PropertyType.IsValueType && Nullability.Create(property).WriteState != NullabilityState.NotNull);
            // An init-only or plain property has its initialiser to fall back on: not required.
            fields.Add(new Field(name, property.PropertyType, nullable, true, null));
        }

        return fields;
    }

    private static Type Underlying(Type type) => Nullable.GetUnderlyingType(type) ?? type;

    private static Type? ElementType(Type type)
    {
        type = Underlying(type);
        if (type == typeof(string) || type == typeof(byte[])) return null;
        if (type.IsArray) return type.GetElementType();
        if (type.IsGenericType && typeof(IEnumerable).IsAssignableFrom(type) && type.GetGenericArguments().Length == 1)
        {
            return type.GetGenericArguments()[0];
        }
        return null;
    }

    private static bool IsObject(Type type)
    {
        type = Underlying(type);
        return type.IsClass && type != typeof(string) && type != typeof(byte[]) && ElementType(type) is null
            || (type.IsValueType && !type.IsPrimitive && !type.IsEnum && type.Namespace?.StartsWith("Vexta", StringComparison.Ordinal) == true);
    }

    /// <summary>A body the route reads as loose JSON: any field is fine.</summary>
    private static bool IsOpen(Type type)
    {
        type = Underlying(type);
        return type == typeof(JsonElement) || typeof(JsonNode).IsAssignableFrom(type) || type == typeof(object)
            || (type.IsGenericType && type.GetGenericTypeDefinition() is var d && (d == typeof(Dictionary<,>) || d == typeof(IDictionary<,>)));
    }

    private static string TypeLabel(Type type)
    {
        var inner = Underlying(type);
        if (ElementType(inner) is { } element) return $"liste de {TypeLabel(element)}";
        if (inner.IsEnum) return "un de : " + string.Join(", ", Enum.GetNames(inner));
        if (inner == typeof(string)) return "texte";
        if (inner == typeof(bool)) return "true ou false";
        if (inner == typeof(Guid)) return "identifiant (uuid)";
        if (inner == typeof(DateOnly)) return "date AAAA-MM-JJ";
        if (inner == typeof(DateTime) || inner == typeof(DateTimeOffset)) return "date et heure ISO 8601";
        if (inner == typeof(TimeOnly)) return "heure HH:MM:SS";
        if (inner == typeof(int) || inner == typeof(long) || inner == typeof(short)) return "nombre entier";
        if (inner == typeof(decimal) || inner == typeof(double) || inner == typeof(float)) return "nombre";
        if (inner == typeof(byte[])) return "base64";
        if (IsOpen(inner)) return "objet libre";
        return "objet";
    }

    private static string JsonName(string name) => JsonNamingPolicy.CamelCase.ConvertName(name);

    private static bool ConstraintsHold(RoutePattern pattern, RouteValueDictionary values)
    {
        foreach (var parameter in pattern.Parameters)
        {
            if (!values.TryGetValue(parameter.Name, out var raw) || raw is null) continue;
            var text = raw.ToString() ?? "";
            foreach (var policy in parameter.ParameterPolicies)
            {
                var content = policy.Content ?? "";
                if (content == "guid" && !Guid.TryParse(text, out _)) return false;
                if (content == "int" && !int.TryParse(text, out _)) return false;
                if (content == "long" && !long.TryParse(text, out _)) return false;
            }
        }
        return true;
    }
}
