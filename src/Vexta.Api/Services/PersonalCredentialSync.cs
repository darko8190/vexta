using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;

namespace Vexta.Api.Services;

/// <summary>
/// Copies the cards, licences and trainings on somebody's own CV into the employee file of every
/// company they work for.
///
/// The person keeps them; each employer reads them. Copies rather than links, like an
/// application: the company's file is in the company's space, served from its own prefix, and
/// the expiry list it sorts by has to be its own rows. A copy made from the CV is recognised by
/// <see cref="EmployeeCredential.PersonalCredentialId"/> and is only ever rewritten from the CV;
/// what the company typed in itself is never touched.
/// </summary>
public interface IPersonalCredentialSync
{
    /// <summary>Brings every employer of this account up to date. Saves.</summary>
    Task SyncAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Stages one employee file's copies, for an account just linked to it. The caller saves.</summary>
    Task SyncEmployeeAsync(Guid userId, Guid employeeId, Guid tenantId, CancellationToken ct = default);
}

public class PersonalCredentialSync(
    VextaDbContext db,
    IR2StorageService storage,
    ILogger<PersonalCredentialSync> logger) : IPersonalCredentialSync
{
    public async Task SyncAsync(Guid userId, CancellationToken ct = default)
    {
        // Every company that has them on file, active or not: a card renewed while on a seasonal
        // layoff should be the current one when they come back.
        var employees = await db.Employees.IgnoreQueryFilters().AsNoTracking()
            .Where(e => e.UserId == userId)
            .Select(e => new { e.Id, e.TenantId })
            .ToListAsync(ct);

        if (employees.Count == 0) return;

        var credentials = await CredentialsAsync(userId, ct);
        foreach (var employee in employees)
        {
            await ApplyAsync(credentials, employee.Id, employee.TenantId, ct);
        }

        await db.SaveChangesAsync(ct);
    }

    public async Task SyncEmployeeAsync(Guid userId, Guid employeeId, Guid tenantId, CancellationToken ct = default)
    {
        var credentials = await CredentialsAsync(userId, ct);
        await ApplyAsync(credentials, employeeId, tenantId, ct);
    }

    private Task<List<PersonalCredential>> CredentialsAsync(Guid userId, CancellationToken ct) =>
        db.PersonalCredentials.AsNoTracking()
            .Where(c => c.UserId == userId)
            .OrderBy(c => c.SortOrder)
            .ToListAsync(ct);

    private async Task ApplyAsync(
        List<PersonalCredential> credentials, Guid employeeId, Guid tenantId, CancellationToken ct)
    {
        var copies = await db.EmployeeCredentials.IgnoreQueryFilters()
            .Where(c => c.TenantId == tenantId && c.EmployeeId == employeeId && c.PersonalCredentialId != null)
            .ToListAsync(ct);

        var kept = credentials.Select(c => c.Id).ToHashSet();
        foreach (var gone in copies.Where(c => !kept.Contains(c.PersonalCredentialId!.Value)))
        {
            await DropPhotosAsync(gone, ct);
            db.EmployeeCredentials.Remove(gone);
        }

        foreach (var source in credentials)
        {
            var copy = copies.FirstOrDefault(c => c.PersonalCredentialId == source.Id);
            if (copy is null)
            {
                copy = new EmployeeCredential
                {
                    TenantId = tenantId,
                    EmployeeId = employeeId,
                    Name = source.Name,
                    PersonalCredentialId = source.Id
                };
                db.EmployeeCredentials.Add(copy);
            }

            copy.Kind = source.Kind;
            copy.Name = source.Name;
            copy.IssuedOn = source.StartedOn;
            copy.ExpiresOn = source.EndedOn;
            copy.Note = source.Note;
            copy.UpdatedAt = DateTimeOffset.UtcNow;

            // Copied again only when the photos changed: a copy is a request to the bucket and
            // a row in the company's library, and most saves of a CV do not touch the cards.
            var key = string.Join(",", source.PhotoMediaAssetIds);
            if (copy.PersonalPhotoKey == key) continue;

            await DropPhotosAsync(copy, ct);
            var photos = new List<Guid>();
            foreach (var photoId in source.PhotoMediaAssetIds)
            {
                if (await CopyAsync(photoId, tenantId, ct) is { } copied) photos.Add(copied);
            }

            copy.MediaAssetId = photos.Count > 0 ? photos[0] : null;
            copy.MoreMediaAssetIds = photos.Skip(1).ToList();
            copy.PersonalPhotoKey = key;
        }
    }

    /// <summary>The company's copies of the photos, removed with the card or before new ones.</summary>
    private async Task DropPhotosAsync(EmployeeCredential copy, CancellationToken ct)
    {
        var ids = copy.MoreMediaAssetIds.ToList();
        if (copy.MediaAssetId is { } first) ids.Add(first);
        if (ids.Count == 0) return;

        var assets = await db.MediaAssets.IgnoreQueryFilters()
            .Where(m => ids.Contains(m.Id) && m.TenantId == copy.TenantId)
            .ToListAsync(ct);

        foreach (var asset in assets)
        {
            try
            {
                await storage.DeleteAsync(asset.ObjectKey, ct);
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Suppression de la copie {AssetId} impossible.", asset.Id);
            }
            db.MediaAssets.Remove(asset);
        }

        copy.MediaAssetId = null;
        copy.MoreMediaAssetIds = [];
    }

    private async Task<Guid?> CopyAsync(Guid assetId, Guid tenantId, CancellationToken ct)
    {
        var source = await db.MediaAssets.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == assetId, ct);
        if (source is null) return null;

        var copy = new MediaAsset
        {
            TenantId = tenantId,
            ObjectKey = $"{tenantId}/{Guid.NewGuid()}{Path.GetExtension(source.FileName)}",
            FileName = source.FileName,
            ContentType = source.ContentType,
            ContentEncoding = source.ContentEncoding,
            SizeBytes = source.SizeBytes,
            OriginalSizeBytes = source.OriginalSizeBytes,
            UploadedById = null
        };

        try
        {
            await storage.CopyAsync(source.ObjectKey, copy.ObjectKey, ct);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Copie de la photo {AssetId} vers le locataire {TenantId} impossible.", assetId, tenantId);
            return null;
        }

        db.MediaAssets.Add(copy);
        return copy.Id;
    }
}
