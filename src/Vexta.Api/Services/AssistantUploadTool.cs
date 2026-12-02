using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.Json;

namespace Vexta.Api.Services;

/// <summary>
/// The file an outside assistant cannot send through <see cref="AssistantApiTool"/>: that tool
/// speaks JSON, and a picture reaches Vexta's library through a signed upload, not a JSON body.
///
/// The assistant hands over an address (or the bytes in base64); this fetches them and walks the
/// same three doors the browser does — upload-url, relay, confirm — as the key's owner, so the
/// company's walls and the size limit are the API's own. What comes back is the library id, which
/// the assistant then pins where it belongs with an ordinary call (a product's images, a document).
/// </summary>
public class AssistantUploadTool(HttpClient api, HttpClient web, string baseAddress, string authorization, bool canWrite)
{
    public const string Name = "televerser_fichier";

    /// <summary>The named HttpClient that fetches outside addresses; see Program.cs.</summary>
    public const string DownloadClient = "mcp-download";

    /// <summary>Opens the socket only to a public address, whatever the name resolved to.</summary>
    public static async ValueTask<Stream> ConnectPublicOnlyAsync(SocketsHttpConnectionContext context, CancellationToken ct)
    {
        var host = context.DnsEndPoint.Host;
        var addresses = IPAddress.TryParse(host, out var literal) ? [literal] : await Dns.GetHostAddressesAsync(host, ct);
        var target = addresses.FirstOrDefault(IsPublic)
            ?? throw new HttpRequestException("Cette adresse n'est pas publique.");
        if (addresses.Any(address => !IsPublic(address))) throw new HttpRequestException("Cette adresse n'est pas publique.");

        var socket = new Socket(target.AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
        try
        {
            await socket.ConnectAsync(new IPEndPoint(target, context.DnsEndPoint.Port), ct);
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }

    /// <summary>Well under the library's 50 Mo: a picture for a product, not a video.</summary>
    private const long MaxBytes = 15L * 1024 * 1024;

    public const string Description =
        "Ajoute une image ou un PDF à la bibliothèque de Vexta et répond son mediaAssetId. Donnez l'adresse "
        + "https publique du fichier (url), ou son contenu en base64. Le fichier ne sert à rien seul : "
        + "reliez-le ensuite avec appeler_api. Pour les images d'un produit : POST api/products/{id}/images "
        + "avec {\"images\":[{\"mediaAssetId\":\"…\",\"name\":null,\"isPrimary\":true}]} — la liste envoyée "
        + "remplace celle du produit, donc incluez les images qu'il a déjà (GET api/products/{id}/images).";

    public static JsonElement Schema() => JsonSerializer.SerializeToElement(new
    {
        type = "object",
        properties = new
        {
            url = new { type = "string", description = "L'adresse https publique de l'image ou du PDF." },
            base64 = new { type = "string", description = "Le contenu du fichier en base64, si vous n'avez pas d'adresse." },
            nom = new { type = "string", description = "Le nom du fichier, par exemple clavier-mecanique.jpg. Facultatif avec une adresse." },
        },
    });

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<string> ExecuteAsync(string argumentsJson, CancellationToken ct)
    {
        if (!canWrite)
        {
            return "Refusé. Cette clé est en lecture seule : elle ne peut rien ajouter à la bibliothèque.";
        }

        string? url, base64, name;
        try
        {
            using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(argumentsJson) ? "{}" : argumentsJson);
            var root = document.RootElement;
            url = root.TryGetProperty("url", out var u) ? u.GetString()?.Trim() : null;
            base64 = root.TryGetProperty("base64", out var b) ? b.GetString()?.Trim() : null;
            name = root.TryGetProperty("nom", out var n) ? n.GetString()?.Trim() : null;
        }
        catch (JsonException ex)
        {
            return $"Refusé. Les arguments ne sont pas du JSON valide : {ex.Message}";
        }

        byte[] bytes;
        string? contentType = null;
        if (!string.IsNullOrEmpty(base64))
        {
            // A data: URL is accepted as is: it is what an assistant most often has in hand.
            if (base64.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && base64.IndexOf(',') is var comma and > 0)
            {
                var header = base64[5..comma];
                contentType = header.Split(';')[0];
                base64 = base64[(comma + 1)..];
            }
            try
            {
                bytes = Convert.FromBase64String(base64);
            }
            catch (FormatException)
            {
                return "Refusé. Le contenu base64 n'est pas valide.";
            }
        }
        else if (!string.IsNullOrEmpty(url))
        {
            var (downloaded, type, error) = await DownloadAsync(url, ct);
            if (error is not null) return $"Refusé. {error}";
            bytes = downloaded!;
            contentType = type;
            name ??= Path.GetFileName(new Uri(url).AbsolutePath);
        }
        else
        {
            return "Refusé. Donnez l'adresse du fichier (url) ou son contenu (base64).";
        }

        if (bytes.Length == 0 || bytes.LongLength > MaxBytes) return "Refusé. Le fichier doit peser entre 1 octet et 15 Mo.";

        contentType = Sniff(bytes) ?? contentType;
        if (contentType is null || !(contentType.StartsWith("image/", StringComparison.Ordinal) || contentType == "application/pdf"))
        {
            return "Refusé. Seules les images (JPEG, PNG, GIF, WebP) et les PDF sont acceptés.";
        }

        name = FileName(name, contentType);

        try
        {
            using var ask = Request(HttpMethod.Post, "api/media/upload-url");
            ask.Content = JsonContent.Create(new { fileName = name, contentType, sizeBytes = bytes.LongLength, contentEncoding = (string?)null });
            using var asked = await api.SendAsync(ask, ct);
            if (!asked.IsSuccessStatusCode) return await Failed("la préparation du téléversement", asked, ct);
            var slot = await asked.Content.ReadFromJsonAsync<UploadSlot>(Json, ct);
            if (slot?.ObjectKey is null) return "L'application n'a pas donné d'emplacement pour le fichier.";

            using var relay = Request(HttpMethod.Post, "api/media/relay");
            var form = new MultipartFormDataContent();
            var file = new ByteArrayContent(bytes);
            file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
            form.Add(file, "file", name);
            form.Add(new StringContent(slot.ObjectKey), "objectKey");
            form.Add(new StringContent(contentType), "contentType");
            relay.Content = form;
            using var relayed = await api.SendAsync(relay, ct);
            if (!relayed.IsSuccessStatusCode) return await Failed("l'envoi du fichier", relayed, ct);

            using var confirm = Request(HttpMethod.Post, "api/media/confirm");
            confirm.Content = JsonContent.Create(new
            {
                objectKey = slot.ObjectKey,
                fileName = name,
                contentType,
                sizeBytes = bytes.LongLength,
                originalSizeBytes = bytes.LongLength,
                contentEncoding = (string?)null,
            });
            using var confirmed = await api.SendAsync(confirm, ct);
            if (!confirmed.IsSuccessStatusCode) return await Failed("l'enregistrement dans la bibliothèque", confirmed, ct);

            var asset = await confirmed.Content.ReadAsStringAsync(ct);
            return $"Fichier ajouté à la bibliothèque. Reliez-le avec son id (mediaAssetId = « id » ci-dessous).\n{asset}";
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return $"Le téléversement n'a pas abouti : {ex.Message}";
        }
    }

    private HttpRequestMessage Request(HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, new Uri(new Uri(baseAddress), path));
        request.Headers.TryAddWithoutValidation("Authorization", authorization);
        return request;
    }

    private static async Task<string> Failed(string step, HttpResponseMessage response, CancellationToken ct) =>
        $"Échec pendant {step} : HTTP {(int)response.StatusCode} {await response.Content.ReadAsStringAsync(ct)}";

    /// <summary>
    /// Fetches what an outside party pointed at, from inside Vexta's network — so only https, only
    /// public addresses (checked on what the name resolves to, at every redirect), and a size cap
    /// read as the bytes come in rather than trusted from a header.
    /// </summary>
    private async Task<(byte[]? Bytes, string? ContentType, string? Error)> DownloadAsync(string address, CancellationToken ct)
    {
        for (var hop = 0; hop < 4; hop++)
        {
            if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
                return (null, null, "Seule une adresse https est acceptée.");
            if (!await IsPublicAsync(uri.DnsSafeHost, ct))
                return (null, null, "Cette adresse n'est pas publique.");

            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            request.Headers.UserAgent.ParseAdd("Mozilla/5.0 (compatible; VextaBot/1.0; +https://vexta.ca)");
            using var response = await web.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);

            if ((int)response.StatusCode is >= 300 and < 400 && response.Headers.Location is { } next)
            {
                address = new Uri(uri, next).ToString();
                continue;
            }
            if (!response.IsSuccessStatusCode)
                return (null, null, $"L'adresse a répondu HTTP {(int)response.StatusCode}.");
            if (response.Content.Headers.ContentLength > MaxBytes)
                return (null, null, "Le fichier dépasse 15 Mo.");

            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var buffer = new MemoryStream();
            var chunk = new byte[81920];
            int read;
            while ((read = await stream.ReadAsync(chunk, ct)) > 0)
            {
                buffer.Write(chunk, 0, read);
                if (buffer.Length > MaxBytes) return (null, null, "Le fichier dépasse 15 Mo.");
            }

            return (buffer.ToArray(), response.Content.Headers.ContentType?.MediaType, null);
        }

        return (null, null, "Trop de redirections.");
    }

    private static async Task<bool> IsPublicAsync(string host, CancellationToken ct)
    {
        IPAddress[] addresses;
        try
        {
            addresses = IPAddress.TryParse(host, out var literal) ? [literal] : await Dns.GetHostAddressesAsync(host, ct);
        }
        catch (SocketException)
        {
            return false;
        }

        return addresses.Length > 0 && addresses.All(IsPublic);
    }

    private static bool IsPublic(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any)) return false;

        if (ip.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = ip.GetAddressBytes();
            return !(b[0] == 10
                || b[0] == 0
                || (b[0] == 100 && b[1] >= 64 && b[1] <= 127)
                || (b[0] == 169 && b[1] == 254)
                || (b[0] == 172 && b[1] >= 16 && b[1] <= 31)
                || (b[0] == 192 && b[1] == 168)
                || b[0] >= 224);
        }

        return !(ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast || ip.IsIPv6UniqueLocal);
    }

    /// <summary>What the bytes are, read off their first bytes rather than taken from a header.</summary>
    private static string? Sniff(byte[] b)
    {
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return "image/png";
        if (b.Length >= 6 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F') return "image/gif";
        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        if (b.Length >= 4 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F') return "application/pdf";
        return null;
    }

    private static string FileName(string? name, string contentType)
    {
        var extension = contentType switch
        {
            "image/jpeg" => ".jpg",
            "image/png" => ".png",
            "image/gif" => ".gif",
            "image/webp" => ".webp",
            "application/pdf" => ".pdf",
            _ => "",
        };
        var clean = string.IsNullOrWhiteSpace(name) ? "fichier" : Path.GetFileNameWithoutExtension(name.Trim());
        if (string.IsNullOrWhiteSpace(clean)) clean = "fichier";
        if (clean.Length > 150) clean = clean[..150];
        return clean + extension;
    }

    private sealed record UploadSlot(string? ObjectKey, string? UploadUrl);
}
