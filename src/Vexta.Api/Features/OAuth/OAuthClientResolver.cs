using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Vexta.Api.Data;

namespace Vexta.Api.Features.OAuth;

/// <summary>Who an OAuth client is, and where a code may be sent for it.</summary>
public record OAuthClientInfo(string ClientId, string Name, IReadOnlyList<string> RedirectUris)
{
    /// <summary>
    /// Exact match, except that a loopback address may use any port (RFC 8252 §7.3): a desktop
    /// app picks a free one each time it listens for the answer.
    /// </summary>
    public bool Allows(string redirectUri)
    {
        if (RedirectUris.Contains(redirectUri, StringComparer.Ordinal)) return true;
        if (!Uri.TryCreate(redirectUri, UriKind.Absolute, out var asked) || !asked.IsLoopback) return false;
        return RedirectUris.Any(registered =>
            Uri.TryCreate(registered, UriKind.Absolute, out var known)
            && known.IsLoopback
            && known.Scheme == asked.Scheme
            && known.Host == asked.Host
            && known.AbsolutePath == asked.AbsolutePath);
    }
}

/// <summary>
/// Finds an OAuth client: one registered here (dynamic registration, client_id « vxc_… »), or one
/// that names itself by the HTTPS address of its metadata document (Client ID Metadata
/// Document, what the MCP specification now prefers). That document is fetched with care — it
/// is an address a stranger chose: HTTPS only, public addresses only, no redirects, small, quick.
/// </summary>
public class OAuthClientResolver(VextaDbContext db, IHttpClientFactory httpClientFactory, IMemoryCache cache, ILogger<OAuthClientResolver> logger)
{
    public const string MetadataHttpClient = "oauth-client-metadata";
    private const int MaxDocumentBytes = 10 * 1024;

    public async Task<OAuthClientInfo?> FindAsync(string? clientId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(clientId) || clientId.Length > 500) return null;

        if (!clientId.StartsWith("https://", StringComparison.Ordinal))
        {
            var client = await db.OAuthClients.AsNoTracking().FirstOrDefaultAsync(c => c.ClientId == clientId, ct);
            return client is null ? null : new OAuthClientInfo(client.ClientId, client.Name, client.RedirectUris);
        }

        var cacheKey = $"oauth-cimd:{clientId}";
        if (cache.TryGetValue(cacheKey, out OAuthClientInfo? cached)) return cached;

        var info = await FetchMetadataAsync(clientId, ct);
        if (info is not null)
        {
            cache.Set(cacheKey, info, new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10) });
        }
        return info;
    }

    private async Task<OAuthClientInfo?> FetchMetadataAsync(string clientId, CancellationToken ct)
    {
        if (!Uri.TryCreate(clientId, UriKind.Absolute, out var url) || url.Scheme != Uri.UriSchemeHttps || url.AbsolutePath == "/")
            return null;

        try
        {
            var http = httpClientFactory.CreateClient(MetadataHttpClient);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(5));

            using var response = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (!response.IsSuccessStatusCode) return null;
            if (response.Content.Headers.ContentLength > MaxDocumentBytes) return null;

            await using var stream = await response.Content.ReadAsStreamAsync(timeout.Token);
            var buffer = new byte[MaxDocumentBytes + 1];
            var read = 0;
            while (read < buffer.Length)
            {
                var n = await stream.ReadAsync(buffer.AsMemory(read), timeout.Token);
                if (n == 0) break;
                read += n;
            }
            if (read > MaxDocumentBytes) return null;

            using var document = JsonDocument.Parse(buffer.AsMemory(0, read));
            var root = document.RootElement;

            // The document must name itself: a page that merely lists redirect addresses is not
            // a client's own word.
            if (root.TryGetProperty("client_id", out var id) is false || id.GetString() != clientId) return null;
            if (!root.TryGetProperty("redirect_uris", out var uris) || uris.ValueKind != JsonValueKind.Array) return null;

            var redirects = uris.EnumerateArray()
                .Select(u => u.ValueKind == JsonValueKind.String ? u.GetString() : null)
                .Where(u => u is not null && u.Length <= 500)
                .Select(u => u!)
                .Take(20)
                .ToList();
            if (redirects.Count == 0) return null;

            var name = root.TryGetProperty("client_name", out var n2) && n2.ValueKind == JsonValueKind.String
                ? n2.GetString()!.Trim()
                : url.Host;
            if (name.Length == 0) name = url.Host;
            if (name.Length > 100) name = name[..100];

            return new OAuthClientInfo(clientId, name, redirects);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException)
        {
            logger.LogInformation("OAuth client metadata at {ClientId} could not be read: {Message}", clientId, ex.Message);
            return null;
        }
    }

    /// <summary>
    /// The connection itself refuses any address that is not on the public internet, checked
    /// on the address actually dialled — so a name that resolves to a public address when asked
    /// and to an internal one a second later still cannot reach inside.
    /// </summary>
    public static SocketsHttpHandler CreateHandler() => new()
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        ConnectTimeout = TimeSpan.FromSeconds(5),
        ConnectCallback = async (context, ct) =>
        {
            var addresses = await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, ct);
            var target = addresses.FirstOrDefault(IsPublic)
                ?? throw new HttpRequestException("Adresse non publique refusée.");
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
        },
    };

    private static bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (IPAddress.IsLoopback(address)) return false;

        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = address.GetAddressBytes();
            return !(b[0] == 10
                || b[0] == 0
                || (b[0] == 100 && b[1] >= 64 && b[1] <= 127)
                || (b[0] == 169 && b[1] == 254)
                || (b[0] == 172 && b[1] >= 16 && b[1] <= 31)
                || (b[0] == 192 && b[1] == 168)
                || b[0] >= 224);
        }

        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (address.IsIPv6LinkLocal || address.IsIPv6SiteLocal || address.IsIPv6Multicast) return false;
            var b = address.GetAddressBytes();
            // fc00::/7, unique local.
            return (b[0] & 0xFE) != 0xFC && !address.Equals(IPAddress.IPv6None);
        }

        return false;
    }
}
