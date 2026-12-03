using System.Net;
using System.Net.Sockets;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Services;

/// <summary>
/// Puts a file into a company's library from an address or from base64, without a browser.
///
/// An assistant (ChatGPT, Claude, the one inside Vexta) speaks JSON and cannot do the browser's
/// signed upload. It can name a picture's address, though, and that is enough: Vexta fetches it,
/// checks what it is, stores it and records it, in one call. Behind api/media/importer and
/// api/products/{id}/images/importer.
/// </summary>
public class MediaImportService(VextaDbContext db, IR2StorageService storage, IHttpClientFactory httpClientFactory)
{
    /// <summary>The named HttpClient that fetches outside addresses; see Program.cs.</summary>
    public const string DownloadClient = "mcp-download";

    /// <summary>Well under the library's 50 Mo: a picture for a product, not a video.</summary>
    private const long MaxBytes = 15L * 1024 * 1024;

    /// <returns>The new library row, or why there is none.</returns>
    public async Task<(MediaAsset? Asset, string? Error)> ImportAsync(
        Guid tenantId, Guid? userId, string? url, string? base64, string? name, CancellationToken ct)
    {
        url = url?.Trim();
        base64 = base64?.Trim();
        name = name?.Trim();

        byte[] bytes;
        string? contentType = null;
        if (!string.IsNullOrEmpty(base64))
        {
            // A data: URL is accepted as is: it is what an assistant most often has in hand.
            if (base64.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && base64.IndexOf(',') is var comma and > 0)
            {
                contentType = base64[5..comma].Split(';')[0];
                base64 = base64[(comma + 1)..];
            }
            try
            {
                bytes = Convert.FromBase64String(base64);
            }
            catch (FormatException)
            {
                return (null, "Le contenu base64 n'est pas valide.");
            }
        }
        else if (!string.IsNullOrEmpty(url))
        {
            var (downloaded, type, error) = await DownloadAsync(url, ct);
            if (error is not null) return (null, error);
            bytes = downloaded!;
            contentType = type;
            if (string.IsNullOrWhiteSpace(name)) name = Path.GetFileName(new Uri(url).AbsolutePath);
        }
        else
        {
            return (null, "Donnez l'adresse du fichier (url) ou son contenu (base64).");
        }

        if (bytes.Length == 0 || bytes.LongLength > MaxBytes) return (null, "Le fichier doit peser entre 1 octet et 15 Mo.");

        // What the bytes are, not what a header or a file name claims.
        contentType = Sniff(bytes);
        if (contentType is null) return (null, "Seules les images (JPEG, PNG, GIF, WebP) et les PDF sont acceptés.");

        var (fileName, extension) = FileName(name, contentType);
        var objectKey = $"{tenantId}/{Guid.NewGuid()}{extension}";

        try
        {
            await storage.WriteAsync(objectKey, bytes, contentType, ct);
        }
        catch (InvalidOperationException ex)
        {
            return (null, ex.Message);
        }

        var asset = new MediaAsset
        {
            TenantId = tenantId,
            ObjectKey = objectKey,
            FileName = fileName,
            ContentType = contentType,
            SizeBytes = bytes.LongLength,
            OriginalSizeBytes = bytes.LongLength,
            UploadedById = userId,
        };
        db.MediaAssets.Add(asset);
        await db.SaveChangesAsync(ct);
        return (asset, null);
    }

    /// <summary>
    /// Fetches what an outside party pointed at, from inside Vexta's network — so only https, only
    /// public addresses (checked again at connect time by <see cref="ConnectPublicOnlyAsync"/>, and
    /// at every redirect), and a size cap read as the bytes come in rather than trusted from a header.
    /// </summary>
    private async Task<(byte[]? Bytes, string? ContentType, string? Error)> DownloadAsync(string address, CancellationToken ct)
    {
        var web = httpClientFactory.CreateClient(DownloadClient);
        try
        {
            for (var hop = 0; hop < 4; hop++)
            {
                if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
                    return (null, null, "Seule une adresse https est acceptée.");
                if (!await IsPublicAsync(uri.DnsSafeHost, ct))
                    return (null, null, "Cette adresse n'est pas publique.");

                using var request = new HttpRequestMessage(HttpMethod.Get, uri);
                request.Headers.UserAgent.ParseAdd("Mozilla/5.0 (compatible; VextaBot/1.0; +https://vexta.ca)");
                request.Headers.Accept.ParseAdd("image/webp,image/png,image/jpeg,image/*;q=0.8,application/pdf,*/*;q=0.5");
                using var response = await web.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);

                if ((int)response.StatusCode is >= 300 and < 400 && response.Headers.Location is { } next)
                {
                    address = new Uri(uri, next).ToString();
                    continue;
                }
                if ((int)response.StatusCode is 401 or 403 or 429)
                    return (null, null, $"Le site a refusé le téléchargement (HTTP {(int)response.StatusCode}) : il bloque les robots. "
                        + "Prenez une image d'un autre site, ou envoyez son contenu en base64.");
                if (!response.IsSuccessStatusCode)
                    return (null, null, $"L'adresse a répondu HTTP {(int)response.StatusCode}.");
                if (response.Content.Headers.ContentType?.MediaType is "text/html" or "application/xhtml+xml")
                    return (null, null, "Cette adresse est une page web, pas une image. Donnez l'adresse directe du fichier "
                        + "(celle qui finit souvent par .jpg, .png ou .webp, obtenue par « Copier l'adresse de l'image »).");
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
        catch (HttpRequestException ex)
        {
            return (null, null, $"Le fichier n'a pas pu être téléchargé : {ex.Message}");
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return (null, null, "L'adresse a mis trop de temps à répondre.");
        }
    }

    /// <summary>Opens the socket only to a public address, whatever the name resolved to.</summary>
    public static async ValueTask<Stream> ConnectPublicOnlyAsync(SocketsHttpConnectionContext context, CancellationToken ct)
    {
        var host = context.DnsEndPoint.Host;
        var addresses = IPAddress.TryParse(host, out var literal) ? [literal] : await Dns.GetHostAddressesAsync(host, ct);
        if (addresses.Length == 0 || addresses.Any(address => !IsPublic(address)))
            throw new HttpRequestException("Cette adresse n'est pas publique.");

        var socket = new Socket(addresses[0].AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
        try
        {
            await socket.ConnectAsync(new IPEndPoint(addresses[0], context.DnsEndPoint.Port), ct);
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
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

    public static string? Sniff(byte[] b)
    {
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "image/jpeg";
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return "image/png";
        if (b.Length >= 6 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F') return "image/gif";
        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        if (b.Length >= 4 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F') return "application/pdf";
        return null;
    }

    private static (string FileName, string Extension) FileName(string? name, string contentType)
    {
        var extension = contentType switch
        {
            "image/jpeg" => ".jpg",
            "image/png" => ".png",
            "image/gif" => ".gif",
            "image/webp" => ".webp",
            _ => ".pdf",
        };
        var clean = string.IsNullOrWhiteSpace(name) ? "" : Path.GetFileNameWithoutExtension(name.Replace('\\', '/').Split('/')[^1]);
        clean = string.Concat(clean.Where(c => !Path.GetInvalidFileNameChars().Contains(c))).Trim();
        if (string.IsNullOrWhiteSpace(clean)) clean = "fichier";
        if (clean.Length > 150) clean = clean[..150];
        return (clean + extension, extension);
    }
}
