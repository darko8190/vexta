using System.Net;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Services;

namespace Vexta.Api.Features.ImportExport;

/// <summary>
/// Fetches the pictures a product import names by address and puts them in the company's
/// library, attached to their product.
///
/// The address comes from a spreadsheet, so it is treated as hostile: only http(s), only public
/// addresses (checked on the IP actually connected to, so a name that resolves to the inside
/// network is refused too), only images, at most 10 Mo each and 100 per file.
/// </summary>
public static class ProductImageImporter
{
    private const long MaxBytes = 10 * 1024 * 1024;
    private const int MaxImages = 100;

    private static readonly HttpClient Client = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = true,
        MaxAutomaticRedirections = 3,
        ConnectTimeout = TimeSpan.FromSeconds(10),
        ConnectCallback = async (context, ct) =>
        {
            var addresses = await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, ct);
            var address = addresses.FirstOrDefault(IsPublic)
                ?? throw new HttpRequestException("Adresse non publique.");
            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(new IPEndPoint(address, context.DnsEndPoint.Port), ct);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        },
    })
    {
        Timeout = TimeSpan.FromSeconds(20),
        DefaultRequestHeaders = { { "User-Agent", "Vexta-Import/1.0" } },
    };

    public static async Task<List<string>> ImportAsync(
        VextaDbContext db, IR2StorageService storage, Guid tenantId, IReadOnlyList<PendingImage> images,
        CancellationToken ct)
    {
        var problems = new List<string>();
        if (images.Count == 0) return problems;
        if (!await storage.IsConfiguredAsync(ct))
        {
            problems.Add("Les images n'ont pas été importées : le stockage des fichiers n'est pas configuré.");
            return problems;
        }

        var productIds = images.Select(i => i.Product.Id).Distinct().ToList();
        var existing = await db.ProductImages.AsNoTracking()
            .Where(i => productIds.Contains(i.ProductId))
            .Select(i => new { i.ProductId, i.MediaAsset!.FileName, i.SortOrder })
            .ToListAsync(ct);

        foreach (var image in images.Take(MaxImages))
        {
            var fileName = FileName(image.Url);
            var mine = existing.Where(e => e.ProductId == image.Product.Id).ToList();
            // Imported again: the same picture is not added twice.
            if (mine.Any(e => e.FileName == fileName)) continue;

            try
            {
                using var response = await Client.GetAsync(image.Url, HttpCompletionOption.ResponseHeadersRead, ct);
                response.EnsureSuccessStatusCode();
                var type = response.Content.Headers.ContentType?.MediaType ?? "";
                if (!type.StartsWith("image/", StringComparison.OrdinalIgnoreCase) || type.Contains("svg"))
                    throw new InvalidDataException("pas une image");
                if (response.Content.Headers.ContentLength > MaxBytes) throw new InvalidDataException("trop lourde");

                await using var stream = await response.Content.ReadAsStreamAsync(ct);
                using var memory = new MemoryStream();
                var buffer = new byte[81920];
                int read;
                while ((read = await stream.ReadAsync(buffer, ct)) > 0)
                {
                    if (memory.Length + read > MaxBytes) throw new InvalidDataException("trop lourde");
                    memory.Write(buffer, 0, read);
                }
                var bytes = memory.ToArray();

                var asset = new MediaAsset
                {
                    TenantId = tenantId,
                    ObjectKey = $"{tenantId}/{Guid.NewGuid()}{Extension(type)}",
                    FileName = fileName,
                    ContentType = type,
                    SizeBytes = bytes.Length,
                    OriginalSizeBytes = bytes.Length,
                };
                await storage.WriteAsync(asset.ObjectKey, bytes, type, ct);
                db.MediaAssets.Add(asset);
                db.ProductImages.Add(new ProductImage
                {
                    TenantId = tenantId,
                    ProductId = image.Product.Id,
                    MediaAssetId = asset.Id,
                    // The first picture of a product that had none becomes its main one.
                    IsPrimary = mine.Count == 0,
                    SortOrder = mine.Count == 0 ? 0 : mine.Max(e => e.SortOrder) + 1,
                });
                existing.Add(new { ProductId = image.Product.Id, FileName = fileName, SortOrder = mine.Count == 0 ? 0 : mine.Max(e => e.SortOrder) + 1 });
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                problems.Add($"Produits, ligne {image.Line} : l'image {image.Url} n'a pas pu être récupérée.");
            }
        }

        if (images.Count > MaxImages)
            problems.Add($"Seules les {MaxImages} premières images ont été importées ; importez le reste en un deuxième fichier.");

        await db.SaveChangesAsync(ct);
        return problems;
    }

    private static string FileName(Uri url)
    {
        var name = Path.GetFileName(url.AbsolutePath);
        if (string.IsNullOrWhiteSpace(name)) name = url.Host;
        name = Uri.UnescapeDataString(name);
        return name.Length > 200 ? name[..200] : name;
    }

    private static string Extension(string type) => type.ToLowerInvariant() switch
    {
        "image/png" => ".png",
        "image/webp" => ".webp",
        "image/gif" => ".gif",
        "image/avif" => ".avif",
        _ => ".jpg",
    };

    private static bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (IPAddress.IsLoopback(address) || address.Equals(IPAddress.Any) || address.Equals(IPAddress.IPv6Any)) return false;
        if (address.AddressFamily == AddressFamily.InterNetworkV6)
            return !(address.IsIPv6LinkLocal || address.IsIPv6SiteLocal || address.IsIPv6UniqueLocal || address.IsIPv6Multicast);

        var b = address.GetAddressBytes();
        return !(b[0] == 10 || b[0] == 127 || b[0] == 0 || b[0] >= 224
            || (b[0] == 172 && b[1] is >= 16 and <= 31)
            || (b[0] == 192 && b[1] == 168)
            || (b[0] == 169 && b[1] == 254)
            || (b[0] == 100 && b[1] is >= 64 and <= 127));
    }
}
