using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Vexta.Api.Data;
using Vexta.Api.Domain;
using Vexta.Api.Features.Clients;
using Vexta.Api.Features.Forms;
using Vexta.Api.Common;
using Vexta.Api.Services;

namespace Vexta.Api.Features.Public;

/// <summary>
/// Filling one of a company's forms from its public page, with no account.
///
/// The same two rules as the page it is reached from: every query names the tenant and ignores
/// the query filters, because there is no signed-in tenant to resolve them against; and nothing
/// is told to the caller that was not deliberately put in a DTO here.
///
/// A third rule applies because this is a stranger writing rather than reading. Everything that
/// arrives is a claim: the company must be paying, its page published, its page showing forms,
/// and this form both published and ticked for the page — all of which <see cref="PublicFormGate"/>
/// settles before a word of the payload is looked at. The questions are then validated by the
/// same rules the office is held to, and the answers' meaning comes from the form's own targets
/// and never from anything the caller names. The caller chooses no tenant, no form's owner and
/// no field's purpose.
///
/// And it is the one write on Vexta with no session behind it, so it is the one write with a
/// ceiling — see <see cref="IPublicSubmissionLimiter"/>.
/// </summary>
[ApiController]
[Route("api/public/companies/{slug}/formulaires")]
[AllowAnonymous]
public class PublicFormsController(
    VextaDbContext db,
    IFormActionRunner actions,
    IPublicSubmissionLimiter limiter,
    ICurrentUserService currentUser,
    FormInvitation invitation,
    FormAssetCode assetCode,
    IMailgunService mail,
    ILogger<PublicFormsController> logger) : ControllerBase
{
    /// <summary>
    /// The questions to fill.
    ///
    /// Fetched on demand rather than carried on the page, like a posting's: most visitors read a
    /// page and fill nothing, and three forms with a dozen questions each would be paid for by
    /// every one of them.
    /// </summary>
    [HttpGet("{formId:guid}")]
    public async Task<ActionResult<PublicFormDto>> Get(string slug, Guid formId, CancellationToken ct)
    {
        var context = await PublicFormGate.ResolveAsync(db, slug, formId, ct);
        if (context is null) return NotFound();

        var form = await ReadAsync(context, ct);
        return form is null ? NotFound() : Ok(form);
    }

    /// <summary>
    /// The same questions reached by the form's own link (/f/{id}) rather than from the
    /// company's page, with the little of the company that page draws: its name, logo and colour.
    /// </summary>
    [HttpGet("~/api/public/formulaires/{formId:guid}")]
    public async Task<ActionResult<SharedFormDto>> GetShared(
        Guid formId, [FromQuery(Name = "jeton")] string? token, CancellationToken ct)
    {
        var shared = await PublicFormGate.ResolveSharedAsync(db, formId, ct);
        if (shared is null) return NotFound();

        var form = await ReadAsync(shared.Form, ct);
        if (form is null) return NotFound();

        // E-mailed to an address one of the company's clients owns: no sign-in asked, and the
        // page says whose record it goes to, so the person can tell it is the right one.
        var invited = await InvitedClientAsync(shared.Form, token, ct);
        if (invited is not null) form = form with { RequiresIdentification = false, CreatesAccount = false };

        return Ok(new SharedFormDto(
            form, shared.Form.TenantId, shared.CompanyName, shared.BrandColor, shared.LogoETag, invited?.Name));
    }

    [HttpPost("{formId:guid}")]
    public async Task<ActionResult<PublicFormResultDto>> Submit(
        string slug, Guid formId, SubmitPublicFormRequest request, CancellationToken ct)
    {
        var context = await PublicFormGate.ResolveAsync(db, slug, formId, ct);
        if (context is null) return NotFound();

        return await FileAsync(context, request, ct);
    }

    [HttpPost("~/api/public/formulaires/{formId:guid}")]
    public async Task<ActionResult<PublicFormResultDto>> SubmitShared(
        Guid formId, SubmitPublicFormRequest request, CancellationToken ct)
    {
        var shared = await PublicFormGate.ResolveSharedAsync(db, formId, ct);
        if (shared is null) return NotFound();

        // A genuine e-mailed link, whatever the form asks for: the company wrote to this person.
        var emailed = invitation.Open(request.Invitation, formId) is not null;
        var result = await FileAsync(
            shared.Form, request, ct, await InvitedClientAsync(shared.Form, request.Invitation, ct), emailed);

        // Filed through an e-mailed link: that send is answered. After the reply is down, and
        // only when it is — a refused reply leaves the office still waiting, which it is.
        if (result.Result is OkObjectResult && invitation.Open(request.Invitation, formId)?.ShareId is { } shareId)
        {
            var share = await db.FormShares.IgnoreQueryFilters()
                .FirstOrDefaultAsync(x => x.Id == shareId && x.FormTemplateId == formId && x.TenantId == shared.Form.TenantId, ct);
            if (share is { AnsweredAt: null })
            {
                share.AnsweredAt = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync(ct);
            }
        }

        return result;
    }

    private async Task<PublicFormDto?> ReadAsync(PublicFormContext context, CancellationToken ct)
    {
        var fields = await FieldsAsync(context.FormId, ct);

        // A form that lost its questions is a form that asks nothing: the same answer as a form
        // that was never there, because there is nothing to put on the screen either way.
        if (fields.Count == 0) return null;

        return new PublicFormDto(
            context.FormId, context.Title, context.Description, context.Kind, fields,
            context.RequiresIdentification, await CreatesClientAsync(context, ct));
    }

    /// <summary>Whether filing this form opens a client file (an active « Créer un client »).</summary>
    private Task<bool> CreatesClientAsync(PublicFormContext context, CancellationToken ct) =>
        db.FormActions.IgnoreQueryFilters().AnyAsync(
            a => a.FormTemplateId == context.FormId && a.TenantId == context.TenantId
                 && a.Kind == FormActionKind.CreerClient && a.IsActive,
            ct);

    /// <summary>Files a reply once a gate has said which form it is for. Shared by both ways in.</summary>
    private async Task<ActionResult<PublicFormResultDto>> FileAsync(
        PublicFormContext context, SubmitPublicFormRequest request, CancellationToken ct, Client? invited = null,
        bool fromEmailedLink = false)
    {
        var address = HttpContext.Connection.RemoteIpAddress?.ToString();

        // Before the answers are read, so a flood costs one gate query rather than a validation
        // pass and a write. 429, which is the status a client should back off on.
        if (limiter.Problem(address, context.TenantId) is { } refusal)
        {
            return StatusCode(StatusCodes.Status429TooManyRequests, new { message = refusal });
        }

        var fields = await db.FormFields.IgnoreQueryFilters().AsNoTracking()
            .Where(f => f.FormTemplateId == context.FormId)
            .OrderBy(f => f.SortOrder)
            .ToListAsync(ct);

        if (fields.Count == 0) return NotFound();

        // A Fichier question cannot be on a public form -- it is refused where the form is put
        // on the page -- but a form edited between the two could carry one. Treated as a 404
        // rather than filed with a hole in it: the office built that question to collect
        // something, and a reply that silently lacks it is worse than no reply.
        if (fields.Any(f => f.Type == FormFieldType.Fichier)) return NotFound();

        // A form that opens a client file is filled from an account, so the file it opens is the
        // person's own and the company appears in their space. An e-mailed link already names
        // the client, and needs none.
        var createsAccount = invited is null && !fromEmailedLink && await CreatesClientAsync(context, ct);
        if (createsAccount && currentUser.UserId is null)
        {
            return StatusCode(StatusCodes.Status401Unauthorized, new
            {
                message = "Créez votre compte Vexta personnel, gratuit, ou connectez-vous : votre dossier client y sera rattaché."
            });
        }

        var given = (request.Answers ?? [])
            .GroupBy(a => a.FieldId)
            .ToDictionary(g => g.Key, g => g.Last().Value);

        // A request about an address only has no asset, and one about an asset only has no work
        // site: what the page hid is dropped here too, whatever came back for it.
        if (fields.FirstOrDefault(f => f.Type == FormFieldType.ObjetDemande) is { } subjectField
            && RequestSubject.Read(given.GetValueOrDefault(subjectField.Id)) is { } subject)
        {
            foreach (var field in fields)
            {
                var hidden = field.Type == FormFieldType.ActifClient ? !subject.Asset
                    : IsAddress(field.Target) && !subject.Address;
                if (hidden) given[field.Id] = null;
            }
        }

        // Validated against the questions and not against what arrived: a field left out of the
        // payload altogether is a field left empty, and a required one has to say so.
        foreach (var field in fields)
        {
            var value = given.GetValueOrDefault(field.Id);
            if (FormAnswerRules.Problem(field, value) is { } problem)
            {
                return BadRequest(new { message = problem });
            }
        }

        // Signed in or not, read from the token the visitor's browser sent along. Only a form
        // that asks for it insists; any other form simply has no use for who it was.
        Client? client = null;
        var userId = currentUser.UserId;

        if (context.RequiresIdentification && invited is not null)
        {
            // The link the company e-mailed stands in for the sign-in: see FormInvitation.
            client = invited;
            if (client.WorkRefusal() is { } barred) return BadRequest(new { message = barred });
        }
        else if (context.RequiresIdentification || (context.Kind == FormKind.Soumission && userId is not null))
        {
            // A quote request asks for no account, but one that is signed in still files it on
            // their record: the office then prices it for a client it knows.
            if (userId is not { } signedIn)
            {
                return StatusCode(StatusCodes.Status401Unauthorized, new
                {
                    message = "Connectez-vous à votre compte Vexta pour remplir ce formulaire : il s'ajoute à votre dossier."
                });
            }

            client = await ClientFiles.FindForUserAsync(db, context.TenantId, signedIn, ct)
                ?? await ClientFiles.OpenForUserAsync(db, context.TenantId, signedIn, $"le formulaire « {context.Title} »", ct);

            if (client is null) return StatusCode(StatusCodes.Status401Unauthorized, new { message = "Votre compte est introuvable. Reconnectez-vous." });

            if (client.WorkRefusal() is { } barred) return BadRequest(new { message = barred });
        }

        // Without an account, a quote request still lands on the file of the client who owns the
        // address typed in: the company knows them already. Proved by the code sent there when an
        // asset was picked from their list; taken at its word otherwise, as the asset action is.
        Client? byEmail = null;
        if (client is null && context.Kind == FormKind.Soumission)
        {
            var typed = fields.Where(f => f.Target == FormFieldTarget.Courriel)
                .Select(f => Clean(given.GetValueOrDefault(f.Id))).FirstOrDefault(v => v is not null);
            var proved = assetCode.OpenProof(context.FormId, request.AssetProof);
            if ((proved ?? typed) is { } email)
            {
                byEmail = await FormInvitation.ClientForAsync(db, context.TenantId, email, ct);
                if (byEmail?.WorkRefusal() is not null) byEmail = null;
            }

            // An asset picked from a list is only taken from the list the code opened.
            var picksListed = fields.Any(f => f.Type == FormFieldType.ActifClient && Guid.TryParse(given.GetValueOrDefault(f.Id), out _));
            if (picksListed && (proved is null || byEmail is null))
                return BadRequest(new { message = "Confirmez votre courriel avec le code reçu pour choisir un de vos actifs." });

            client = byEmail;
        }

        // An asset is one of this client's, or it is not taken: the id came from the browser.
        var assets = new Dictionary<Guid, ClientAsset>();
        var described = new Dictionary<Guid, NewAsset>();
        foreach (var field in fields.Where(f => f.Type == FormFieldType.ActifClient))
        {
            var value = given.GetValueOrDefault(field.Id);
            if (NewAsset.Read(value) is { } fresh)
            {
                described[field.Id] = fresh;
                continue;
            }
            if (!Guid.TryParse(value, out var assetId)) continue;
            var asset = client is null ? null : await db.ClientAssets.IgnoreQueryFilters()
                .FirstOrDefaultAsync(a => a.Id == assetId && a.TenantId == context.TenantId && a.ClientId == client.Id, ct);
            if (asset is null) return BadRequest(new { message = $"L'actif choisi pour « {field.Label} » n'est pas dans votre dossier." });
            assets[field.Id] = asset;
        }

        // A new asset is filed straight away on the client's record — opened as a prospect from
        // the answers when the company does not know them yet — so it is already there for the
        // quote, and in the person's own space once they sign up with this address.
        if (described.Count > 0)
        {
            if (client is null && context.Kind == FormKind.Soumission)
            {
                client = await ClientFiles.ProspectFromAnswersAsync(db, context.TenantId,
                    target => fields.Where(f => f.Target == target)
                        .Select(f => Clean(given.GetValueOrDefault(f.Id))).FirstOrDefault(v => v is not null),
                    ct);
            }
            if (client is null)
                return BadRequest(new { message = "Donnez votre prénom et votre nom : l'actif s'ajoute à votre dossier." });

            foreach (var (fieldId, fresh) in described)
            {
                var filed = $"Ajouté par le formulaire « {context.Title} » le {BusinessDay.Today:yyyy-MM-dd}.";
                var asset = new ClientAsset
                {
                    TenantId = context.TenantId,
                    ClientId = client.Id,
                    AssetTypeId = await ClientFiles.AssetTypeAsync(db, context.TenantId, fresh.TypeName, ct),
                    Label = fresh.Label!.Trim(),
                    Make = Clean(fresh.Make),
                    Model = Clean(fresh.Model),
                    Year = fresh.Year,
                    SerialNumber = Clean(fresh.SerialNumber),
                    Reference = Clean(fresh.Reference),
                    Usage = fresh.Usage,
                    UsageUnit = fresh.Usage is null ? null : Clean(fresh.UsageUnit),
                    Notes = fresh.NotesText() is { } notes ? $"{notes}\n{filed}" : filed
                };
                db.ClientAssets.Add(asset);
                assets[fieldId] = asset;
            }
        }

        var submission = new FormSubmission
        {
            TenantId = context.TenantId,
            FormTemplateId = context.FormId,
            // The account when the form asked for one; otherwise nobody, and the name is taken
            // from the answers themselves below, which is the only name there is.
            SubmittedByUserId = (client is not null && invited is null && byEmail is null) || createsAccount ? userId : null,
            SubmittedByName = client?.Name ?? NameFrom(fields, given),
            // The file it belongs to, which is what the asset action attaches to.
            CreatedClientId = client?.Id,
            FromPublicPage = true
        };

        db.FormSubmissions.Add(submission);

        for (var index = 0; index < fields.Count; index++)
        {
            var field = fields[index];

            db.FormAnswers.Add(new FormAnswer
            {
                TenantId = context.TenantId,
                SubmissionId = submission.Id,
                FormFieldId = field.Id,
                // Copies, not references, exactly as for a reply from the crew: renaming the
                // question next spring must not rewrite what a visitor answered today.
                Label = field.Label,
                Type = field.Type,
                Value = described.TryGetValue(field.Id, out var fresh) ? fresh.Text()
                    : assets.TryGetValue(field.Id, out var picked) ? picked.Label
                    : Clean(given.GetValueOrDefault(field.Id)),
                ClientAssetId = assets.GetValueOrDefault(field.Id)?.Id,
                SortOrder = index
            });
        }

        await db.SaveChangesAsync(ct);
        limiter.Record(address, context.TenantId);

        // After the answers are safely down, never before: an action that fails must not cost
        // somebody the form they just filled in.
        var log = await actions.RunAsync(submission, ct, fromEmailedLink);
        if (log is not null)
        {
            var tracked = await db.FormSubmissions.IgnoreQueryFilters()
                .FirstAsync(s => s.Id == submission.Id, ct);

            tracked.ActionLog = log.Length > 1000 ? log[..1000] : log;
            await db.SaveChangesAsync(ct);
        }

        // The company's own words when it wrote some. What the actions did is deliberately not
        // reported: a visitor has no use for "client C-0042 créé", and an e-mail address that
        // failed is the company's business and not a stranger's.
        return Ok(new PublicFormResultDto(string.IsNullOrWhiteSpace(context.SuccessMessage)
            ? "Merci, votre demande est envoyée."
            : context.SuccessMessage));
    }

    /// <summary>
    /// The client an e-mailed link vouches for, on a form that files on a client's record. Null
    /// for any other form, and for a token that is forged, expired, for another form, or for an
    /// address no single client of this company owns — the form then asks for a sign-in as usual.
    /// </summary>
    /// <summary>
    /// The assets on the file of whoever is filling the form — from the e-mailed link, or from
    /// their account — for an « Actif du client » question. Empty for anybody else.
    /// </summary>
    [HttpGet("~/api/public/formulaires/{formId:guid}/actifs")]
    public async Task<ActionResult<List<PublicFormAssetDto>>> Assets(
        Guid formId, [FromQuery(Name = "jeton")] string? token, CancellationToken ct)
    {
        var shared = await PublicFormGate.ResolveSharedAsync(db, formId, ct);
        if (shared is null) return NotFound();

        var client = await InvitedClientAsync(shared.Form, token, ct);
        if (client is null && currentUser.UserId is { } userId)
        {
            client = await ClientFiles.FindForUserAsync(db, shared.Form.TenantId, userId, ct);
        }
        if (client is null) return Ok(new List<PublicFormAssetDto>());

        return Ok(await AssetsOfAsync(shared.Form.TenantId, client.Id, ct));
    }

    /// <summary>
    /// Whether the address typed on a quote request has assets on file at the company, so the page
    /// offers a code only when there is something to find. Says nothing of what they are: the list
    /// itself still waits for the code.
    /// </summary>
    [HttpPost("~/api/public/formulaires/{formId:guid}/actifs/connus")]
    public async Task<ActionResult<AssetLookupDto>> HasAssets(
        Guid formId, AssetCodeRequest request, CancellationToken ct)
    {
        var shared = await PublicFormGate.ResolveSharedAsync(db, formId, ct);
        if (shared is null || shared.Form.Kind != FormKind.Soumission) return NotFound();

        var email = request.Email?.Trim() ?? "";
        if (!System.Net.Mail.MailAddress.TryCreate(email, out _) || email.Length > 254)
            return Ok(new AssetLookupDto(false));

        if (!assetCode.LookupAllowed(HttpContext.Connection.RemoteIpAddress?.ToString()))
            return StatusCode(StatusCodes.Status429TooManyRequests,
                new { message = "Plusieurs courriels ont déjà été vérifiés. Réessayez dans une heure." });

        var client = await FormInvitation.ClientForAsync(db, shared.Form.TenantId, email, ct);
        var known = client is not null && await db.ClientAssets.IgnoreQueryFilters()
            .AnyAsync(a => a.TenantId == shared.Form.TenantId && a.ClientId == client.Id && a.IsActive, ct);
        return Ok(new AssetLookupDto(known));
    }

    /// <summary>
    /// Sends a code to the address typed on a quote request, when it belongs to one of the
    /// company's clients, so the person can pick among the assets the company keeps for them.
    /// </summary>
    [HttpPost("~/api/public/formulaires/{formId:guid}/actifs/code")]
    public async Task<ActionResult<AssetCodeChallengeDto>> SendAssetCode(
        Guid formId, AssetCodeRequest request, CancellationToken ct)
    {
        var shared = await PublicFormGate.ResolveSharedAsync(db, formId, ct);
        if (shared is null || shared.Form.Kind != FormKind.Soumission) return NotFound();

        var email = request.Email?.Trim() ?? "";
        if (!System.Net.Mail.MailAddress.TryCreate(email, out _) || email.Length > 254)
            return BadRequest(new { message = "Inscrivez un courriel valide." });

        var caller = HttpContext.Connection.RemoteIpAddress?.ToString();
        if (assetCode.Problem(caller) is { } refusal)
            return StatusCode(StatusCodes.Status429TooManyRequests, new { message = refusal });

        var (code, challenge) = assetCode.Issue(formId, email, caller);

        if (await FormInvitation.ClientForAsync(db, shared.Form.TenantId, email, ct) is not null)
        {
            var company = System.Net.WebUtility.HtmlEncode(shared.CompanyName);
            try
            {
            await mail.SendAsync(
                email, email,
                $"Votre code : {code}",
                $"<p>Voici le code pour retrouver vos actifs chez {company} :</p>"
                + $"<p style=\"font-size:28px;font-weight:600;letter-spacing:6px\">{code}</p>"
                + "<p>Il est valide 15 minutes. Si vous n'avez rien demandé, ignorez ce message.</p>",
                ct,
                shared.CompanyName);
            }
            catch (Exception error) when (error is not OperationCanceledException)
            {
                logger.LogWarning(error, "Le code d'actifs du formulaire {Form} n'a pas pu partir", formId);
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "Le code n'a pas pu être envoyé. Réessayez dans un instant." });
            }
        }

        return Ok(new AssetCodeChallengeDto(challenge));
    }

    /// <summary>The code typed back: the assets of that address's file, and the proof to send with the request.</summary>
    [HttpPost("~/api/public/formulaires/{formId:guid}/actifs/verifier")]
    public async Task<ActionResult<AssetCodeResultDto>> VerifyAssetCode(
        Guid formId, VerifyAssetCodeRequest request, CancellationToken ct)
    {
        var shared = await PublicFormGate.ResolveSharedAsync(db, formId, ct);
        if (shared is null || shared.Form.Kind != FormKind.Soumission) return NotFound();

        if (assetCode.Verify(formId, request.Challenge, request.Code) is not { } email)
            return BadRequest(new { message = "Ce code n'est pas le bon, ou il a expiré. Demandez-en un autre." });

        var client = await FormInvitation.ClientForAsync(db, shared.Form.TenantId, email, ct);
        var assets = client is null ? [] : await AssetsOfAsync(shared.Form.TenantId, client.Id, ct);
        return Ok(new AssetCodeResultDto(assetCode.Prove(formId, email), assets));
    }

    private Task<List<PublicFormAssetDto>> AssetsOfAsync(Guid tenantId, Guid clientId, CancellationToken ct) =>
        db.ClientAssets.IgnoreQueryFilters().AsNoTracking()
            .Where(a => a.TenantId == tenantId && a.ClientId == clientId && a.IsActive)
            .OrderBy(a => a.Label)
            .Select(a => new PublicFormAssetDto(
                a.Id, a.Label,
                a.Address == null ? null : a.Address.Line1,
                a.Address == null ? null : a.Address.Line2,
                a.Address == null ? null : a.Address.City,
                a.Address == null ? null : a.Address.Province,
                a.Address == null ? null : a.Address.PostalCode,
                a.Address == null ? null : a.Address.Country))
            .ToListAsync(ct);

    private async Task<Client?> InvitedClientAsync(PublicFormContext form, string? token, CancellationToken ct)
    {
        if (!form.RequiresIdentification) return null;
        if (invitation.Open(token, form.FormId) is not { } opened) return null;

        return await FormInvitation.ClientForAsync(db, form.TenantId, opened.Email, ct);
    }

    private Task<List<PublicFormFieldDto>> FieldsAsync(Guid formId, CancellationToken ct) =>
        db.FormFields.IgnoreQueryFilters().AsNoTracking()
            .Where(f => f.FormTemplateId == formId)
            .OrderBy(f => f.SortOrder)
            .Select(f => new PublicFormFieldDto(
                f.Id, f.Label, f.HelpText, f.Type, f.IsRequired, f.Options, f.Target))
            .ToListAsync(ct);

    /// <summary>
    /// Who to say filled it, built from the answers the form itself points at a name.
    ///
    /// Read from the targets rather than from any field the caller chooses: a visitor must not
    /// be able to decide what the office sees in the "rempli par" column. Null when the form
    /// asks for no name, and the reply is then simply marked as coming from the page.
    /// </summary>
    private static string? NameFrom(
        IReadOnlyList<FormField> fields, IReadOnlyDictionary<Guid, string?> given)
    {
        string? Of(FormFieldTarget target) => fields
            .Where(f => f.Target == target)
            .Select(f => given.GetValueOrDefault(f.Id))
            .FirstOrDefault(value => !string.IsNullOrWhiteSpace(value))
            ?.Trim();

        var name = Of(FormFieldTarget.NomEntreprise)
            ?? $"{Of(FormFieldTarget.Prenom)} {Of(FormFieldTarget.Nom)}".Trim();

        if (string.IsNullOrWhiteSpace(name)) return null;

        return name.Length > 200 ? name[..200] : name;
    }

    private static bool IsAddress(FormFieldTarget target) =>
        target is >= FormFieldTarget.AdresseRue and <= FormFieldTarget.AdressePays;

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}

/// <summary>One of the company's forms, as a visitor is shown it.</summary>
public record PublicFormDto(
    Guid Id,
    string Title,
    string? Description,
    FormKind Kind,
    List<PublicFormFieldDto> Fields,
    /// <summary>The visitor has to be signed in to send it.</summary>
    bool RequiresIdentification = false,
    /// <summary>
    /// The form opens a client file: it is filled from a Vexta account, made on the spot if
    /// need be, so the file is attached to the person and the company shows in their space.
    /// </summary>
    bool CreatesAccount = false);

/// <summary>
/// A form on the public page, before anybody opens it. The questions are not here: see
/// <see cref="PublicFormsController.Get"/>.
/// </summary>
public record PublicPageFormDto(Guid Id, string Title, string? Description, FormKind Kind);

/// <summary>A form opened from its own link, with what is needed to draw it in the company's colours.</summary>
public record SharedFormDto(
    PublicFormDto Form, Guid TenantId, string CompanyName, string? BrandColor, string? LogoETag,
    /// <summary>The client an e-mailed link fills this form for, without a sign-in.</summary>
    string? InvitedAs = null);

public record PublicFormAnswer(Guid FieldId, string? Value);

/// <param name="Invitation">The token from an e-mailed link (/f/{id}?jeton=…), when there is one.</param>
/// <param name="AssetProof">From a code typed back on a quote request: which address's assets were opened.</param>
public record SubmitPublicFormRequest(List<PublicFormAnswer>? Answers, string? Invitation = null, string? AssetProof = null);

public record AssetCodeRequest(string? Email);

/// <summary>Whether an address has assets on file, before any code is sent.</summary>
public record AssetLookupDto(bool Known);

/// <summary>Kept by the page and sent back with the code.</summary>
public record AssetCodeChallengeDto(string Challenge);

public record VerifyAssetCodeRequest(string? Challenge, string? Code);

public record AssetCodeResultDto(string Proof, List<PublicFormAssetDto> Assets);

/// <summary>What to say back. One sentence, the company's own if it wrote one.</summary>
public record PublicFormResultDto(string Message);

/// <summary>One of the filler's assets, with the address the work is at when it has one.</summary>
public record PublicFormAssetDto(
    Guid Id, string Label, string? Line1, string? Line2, string? City, string? Province, string? PostalCode, string? Country);
