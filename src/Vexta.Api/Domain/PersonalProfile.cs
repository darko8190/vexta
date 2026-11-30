namespace Vexta.Api.Domain;

/// <summary>
/// What somebody with a personal account says about themselves: the curriculum vitae behind an
/// application.
///
/// Keyed by the user and carrying no tenant, which makes it the one record in the application
/// that belongs to a person rather than to a company. That is deliberate and it is the whole
/// point: a tradesperson applies to three companies in a season, and a CV stored inside a
/// company's space would have to be retyped for each of them and would disappear with any one
/// of them. There is no query filter for the same reason -- there is no tenant to filter on --
/// so every query here names the user explicitly.
///
/// Applying never hands a company this row. It makes a <see cref="Candidate"/> in that company's
/// own space, copied from here, exactly as an application that arrived by email would. The
/// company then owns what it received, and the person can change or delete their own CV
/// afterwards without rewriting history inside somebody else's business.
/// </summary>
public class PersonalProfile
{
    /// <summary>One profile per account, so the account's id is the key.</summary>
    public Guid UserId { get; set; }
    public ApplicationUser? User { get; set; }

    /// <summary>
    /// Required to apply. A company that cannot telephone an applicant will not chase them by
    /// email, and the trades run on the telephone.
    /// </summary>
    public string? Phone { get; set; }

    /// <summary>The one line under the name: "Charpentier-menuisier, 12 ans d'expérience".</summary>
    public string? Headline { get; set; }

    /// <summary>A paragraph in their own words. Optional, and usually the best thing on a CV.</summary>
    public string? Summary { get; set; }

    // ---- Where they are, which is half of whether a posting is realistic ----

    /// <summary>The street line, given at sign-up or on the CV. Not printed on the CV itself.</summary>
    public string? Line1 { get; set; }
    public string? Line2 { get; set; }
    public string? City { get; set; }
    public string? Province { get; set; }
    public string? PostalCode { get; set; }
    public string? Country { get; set; }

    /// <summary>When they could start. Null for "right away", which is what most people mean.</summary>
    public DateOnly? AvailableFrom { get; set; }

    /// <summary>
    /// Tickets and licences, one per line: "ASP Construction", "Classe 3", "Nacelle". One column
    /// rather than a table because nothing is ever queried on these -- they are read by a person
    /// deciding whether to call, and a table would buy a join and nothing else.
    /// </summary>
    public string? Skills { get; set; }

    /// <summary>
    /// The languages they speak, and the ones they write, one per line like the skills.
    ///
    /// Two lists rather than one with a level on each: on a site the question is "peut-il
    /// parler au client anglophone" and in the office it is "peut-il écrire le rapport", and
    /// plenty of people answer yes to the first and no to the second. A level scale would ask
    /// them to grade themselves, which nobody does honestly and nobody reads.
    /// </summary>
    public string? SpokenLanguages { get; set; }
    public string? WrittenLanguages { get; set; }

    /// <summary>
    /// The languages, each with how well it is spoken and how well it is written. Replaces the
    /// two lists above, which are still read for a CV saved before this existed.
    /// </summary>
    public List<PersonalLanguage> Languages { get; set; } = [];

    /// <summary>
    /// A CV the person uploaded themselves, when they would rather send their own document than
    /// fill in the fields. Either this or one experience is enough to count as a CV; see
    /// <see cref="IsComplete"/>.
    /// </summary>
    public Guid? ResumeMediaAssetId { get; set; }
    public MediaAsset? ResumeMediaAsset { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public List<PersonalExperience> Experiences { get; set; } = [];
    public List<PersonalEducation> Education { get; set; } = [];
    public List<PersonalCredential> Credentials { get; set; } = [];

    /// <summary>
    /// Whether this is enough of a CV to apply with.
    ///
    /// Two things, and no more: a telephone number, and some account of what they have done --
    /// either one job written down or a document they uploaded. Asking for more would turn a
    /// job application into a form-filling exercise and cost the company the applicants it most
    /// wants; asking for less would send a company a name and nothing to act on.
    ///
    /// Computed here rather than stored, so it can never be stale, and read by both the screen
    /// that nags and the endpoint that refuses.
    /// </summary>
    public bool IsComplete =>
        !string.IsNullOrWhiteSpace(Phone)
        && (Experiences.Count > 0 || ResumeMediaAssetId is not null);
}

/// <summary>One job somebody has held.</summary>
public class PersonalExperience
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }
    public PersonalProfile? Profile { get; set; }

    /// <summary>What they did there — "Charpentier", "Chef d'équipe".</summary>
    public required string Title { get; set; }

    public string? Employer { get; set; }
    public string? Location { get; set; }

    public DateOnly? StartedOn { get; set; }

    /// <summary>Null means they are still there, which is what a blank end date means on a CV.</summary>
    public DateOnly? EndedOn { get; set; }

    public string? Description { get; set; }

    public int SortOrder { get; set; }
}

/// <summary>One thing somebody studied.</summary>
public class PersonalEducation
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }
    public PersonalProfile? Profile { get; set; }

    /// <summary>"DEP Charpenterie-menuiserie", "AEC Estimation".</summary>
    public required string Program { get; set; }

    public string? School { get; set; }

    /// <summary>The year it finished. A year rather than a date: nobody remembers the day.</summary>
    public int? CompletedYear { get; set; }

    public string? Notes { get; set; }

    public int SortOrder { get; set; }
}

/// <summary>
/// A card, a licence or a training somebody holds, with the photos of it.
///
/// Kept on the person for the same reason as the rest of the CV, and copied into the employee
/// file of every company they work for (<c>PersonalCredentialSync</c>): the person keeps their
/// cards up to date once, and each employer sees the current ones without retyping them.
/// </summary>
public class PersonalCredential
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }
    public PersonalProfile? Profile { get; set; }

    public CredentialKind Kind { get; set; } = CredentialKind.Carte;

    /// <summary>"Carte CCQ", "Classe 3", "SIMDUT".</summary>
    public required string Name { get; set; }

    public DateOnly? StartedOn { get; set; }

    /// <summary>When it stops counting. Null for something that does not expire.</summary>
    public DateOnly? EndedOn { get; set; }

    public string? Note { get; set; }

    /// <summary>
    /// Photos of the card, front and back usually, in the person's own space. A list of ids
    /// rather than a table: they are only ever read with the card, in order.
    /// </summary>
    public List<Guid> PhotoMediaAssetIds { get; set; } = [];

    public int SortOrder { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>How well somebody speaks or writes a language. « Aucun » for one only spoken, or only written.</summary>
public enum LanguageLevel
{
    Aucun = 0,
    Notions = 1,
    Intermediaire = 2,
    Courant = 3,
    Maternelle = 4
}

/// <summary>A language on a CV, spoken and written each at its own level.</summary>
public class PersonalLanguage
{
    public required string Name { get; set; }
    public LanguageLevel Spoken { get; set; }
    public LanguageLevel Written { get; set; }

    /// <summary>
    /// The languages a CV saved before levels existed: each one named in either list, at
    /// « Courant » where it was listed and « Aucun » where it was not.
    /// </summary>
    public static List<PersonalLanguage> FromLists(string? spoken, string? written)
    {
        static List<string> Split(string? value) => (value ?? "")
            .Split(['\n', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToList();

        var spokenList = Split(spoken);
        var writtenList = Split(written);
        return spokenList.Concat(writtenList)
            .DistinctBy(name => name.ToLowerInvariant())
            .Select(name => new PersonalLanguage
            {
                Name = name,
                Spoken = spokenList.Contains(name, StringComparer.OrdinalIgnoreCase) ? LanguageLevel.Courant : LanguageLevel.Aucun,
                Written = writtenList.Contains(name, StringComparer.OrdinalIgnoreCase) ? LanguageLevel.Courant : LanguageLevel.Aucun
            })
            .ToList();
    }
}
