using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Caching.Memory;

namespace Vexta.Api.Features.Public;

/// <summary>
/// The code that lets somebody without a Vexta account see the assets a company keeps under
/// their e-mail, on a quote request.
///
/// Typing an address is not proof of owning it: listing the assets of whatever address was typed
/// would show a stranger somebody's vehicles and where their buildings are. So the list opens only
/// to whoever reads that mailbox — six digits sent there, typed back on the form.
///
/// Nothing is stored. The code's hash travels sealed in a challenge the page keeps, good for
/// <see cref="CodeLifetime"/>; once the code checks out, a proof sealed the same way says which
/// address was proved, and the submission brings it back so the asset picked can be checked
/// against that address's file. Tries are counted in memory, like the public submissions.
/// </summary>
public class FormAssetCode(IDataProtectionProvider protection, IMemoryCache cache)
{
    public static readonly TimeSpan CodeLifetime = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan ProofLifetime = TimeSpan.FromHours(3);

    /// <summary>Wrong codes before a challenge is spent. A million codes, five guesses.</summary>
    private const int TriesPerChallenge = 5;

    /// <summary>Codes asked for from one address in an hour.</summary>
    private const int CodesPerAddressPerHour = 5;

    private ITimeLimitedDataProtector Challenges =>
        protection.CreateProtector("Vexta.Forms.AssetCode").ToTimeLimitedDataProtector();

    private ITimeLimitedDataProtector Proofs =>
        protection.CreateProtector("Vexta.Forms.AssetProof").ToTimeLimitedDataProtector();

    /// <summary>Addresses one caller may check for assets in an hour, before a code is asked for.</summary>
    private const int LookupsPerAddressPerHour = 30;

    /// <summary>
    /// Counts a check of whether an address has assets, and says whether this caller has made too
    /// many. The check answers yes or no without a code, so it is held to a pace a person types at.
    /// </summary>
    public bool LookupAllowed(string? caller)
    {
        if (caller is null) return true;
        var key = $"asset-lookup-caller:{caller}";
        var count = cache.TryGetValue(key, out int seen) ? seen : 0;
        if (count >= LookupsPerAddressPerHour) return false;
        Count(key, count + 1, TimeSpan.FromHours(1));
        return true;
    }

    /// <summary>Why no code may be sent to this caller now, or null.</summary>
    public string? Problem(string? caller)
    {
        if (caller is null) return null;
        return cache.TryGetValue(CallerKey(caller), out int count) && count >= CodesPerAddressPerHour
            ? "Plusieurs codes ont déjà été demandés. Réessayez dans une heure."
            : null;
    }

    /// <summary>A new code for this address on this form, and the challenge the page keeps.</summary>
    public (string Code, string Challenge) Issue(Guid formId, string email, string? caller)
    {
        if (caller is not null)
        {
            var key = CallerKey(caller);
            Count(key, (cache.TryGetValue(key, out int count) ? count : 0) + 1, TimeSpan.FromHours(1));
        }

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        var challenge = Challenges.Protect($"{formId:N}|{Normalize(email)}|{Hash(code)}", CodeLifetime);
        return (code, challenge);
    }

    /// <summary>The address the code proves, or null for a wrong, spent or expired one.</summary>
    public string? Verify(Guid formId, string? challenge, string? code)
    {
        if (string.IsNullOrWhiteSpace(challenge) || string.IsNullOrWhiteSpace(code)) return null;

        var key = $"asset-code-tries:{Hash(challenge)}";
        var tries = cache.TryGetValue(key, out int seen) ? seen : 0;
        if (tries >= TriesPerChallenge) return null;
        Count(key, tries + 1, CodeLifetime);

        try
        {
            var parts = Challenges.Unprotect(challenge).Split('|');
            if (parts.Length != 3 || parts[0] != formId.ToString("N")) return null;
            if (!CryptographicOperations.FixedTimeEquals(
                    Encoding.ASCII.GetBytes(parts[2]), Encoding.ASCII.GetBytes(Hash(code.Trim())))) return null;

            Count(key, TriesPerChallenge, CodeLifetime);
            return parts[1];
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    public string Prove(Guid formId, string email) => Proofs.Protect($"{formId:N}|{Normalize(email)}", ProofLifetime);

    /// <summary>The address a proof was made for, when it is genuine, current and for this form.</summary>
    public string? OpenProof(Guid formId, string? proof)
    {
        if (string.IsNullOrWhiteSpace(proof)) return null;
        try
        {
            var parts = Proofs.Unprotect(proof).Split('|');
            return parts.Length == 2 && parts[0] == formId.ToString("N") ? parts[1] : null;
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    /// <summary>The cache has a size limit, so every entry says its size.</summary>
    private void Count(string key, int value, TimeSpan lifetime) =>
        cache.Set(key, value, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = lifetime, Size = 1 });

    private static string Normalize(string email) => email.Trim().ToLowerInvariant();

    private static string CallerKey(string caller) => $"asset-code-caller:{caller}";

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
}
