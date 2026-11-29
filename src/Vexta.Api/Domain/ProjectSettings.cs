namespace Vexta.Api.Domain;

/// <summary>
/// How the crew records its hours on a job. Manuel: the employee types the start, the end and
/// the rest, as on a paper sheet. Punch: Commencer, Pause, Continuer and Terminer, and the
/// clock does the arithmetic.
/// </summary>
public enum LabourEntryMode
{
    Manuel = 0,
    Punch = 1
}

/// <summary>Where a punched entry stands. Aucun is a closed entry, which is every manual one.</summary>
public enum PunchState
{
    Aucun = 0,
    EnCours = 1,
    EnPause = 2
}

/// <summary>A kind of task the company does — « Inspection », « Installation » — from Paramètres › Projets.</summary>
public class TaskType
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public required string Name { get; set; }
    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// How pressing a project is. A list the company keeps: it starts as Basse, Moyenne and Haute
/// and grows from Paramètres › Projets.
/// </summary>
public class ProjectPriority
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public required string Name { get; set; }
    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>What sets an automatic line off.</summary>
public enum AutoLineEvent
{
    ProjetCree = 0,
    TacheCreee = 1
}

/// <summary>The section of the project the automatic line lands in.</summary>
public enum AutoLineSection
{
    MainDoeuvre = 0,
    Materiaux = 1,
    Equipements = 2,
    FraisSupplementaires = 3
}

/// <summary>
/// A line added on its own to a project when something happens to it: a travel fee on every new
/// project, an hour of labour on every inspection task.
/// </summary>
public class ProjectAutoLine
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public AutoLineEvent Event { get; set; }

    /// <summary>For a task event: the type that sets it off. Null means any task.</summary>
    public Guid? TaskTypeId { get; set; }
    public TaskType? TaskType { get; set; }

    /// <summary>Only projects of this category get the line. Null means every project.</summary>
    public Guid? ProjectCategoryId { get; set; }
    public ProjectCategory? ProjectCategory { get; set; }

    public AutoLineSection Section { get; set; }

    public required string Description { get; set; }

    /// <summary>Hours for labour, a quantity for everything else.</summary>
    public decimal Quantity { get; set; } = 1;
    public decimal? UnitCost { get; set; }

    /// <summary>For labour, the hourly rate; 0 takes the company's.</summary>
    public decimal UnitPrice { get; set; }

    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}


/// <summary>
/// How the crew reports its work on an assignment: each section filled freely, or one form of
/// questions at the end — hours, materials, equipment, expenses, whether the job is done.
/// </summary>
public enum AssignmentEntryMode
{
    Libre,
    Formulaire
}

public enum AssignmentQuestionType
{
    Texte,
    Nombre,
    OuiNon
}

/// <summary>Where the answer to a company's own question lands on the project.</summary>
public enum AssignmentQuestionTarget
{
    Notes,
    MainDoeuvre,
    Materiaux,
    Equipements,
    FraisSupplementaires
}

/// <summary>
/// A question of the company's own, asked at the end of the work form after the built-in ones.
/// A number answer becomes the quantity of a line in the chosen section, a « oui » a line of
/// one; the line carries the description, cost and price given here. A text answer — and any
/// answer sent to Notes — is written in the project's notes.
/// </summary>
public class AssignmentQuestion
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public required string Label { get; set; }
    public AssignmentQuestionType Type { get; set; } = AssignmentQuestionType.Texte;
    public AssignmentQuestionTarget Target { get; set; } = AssignmentQuestionTarget.Notes;

    /// <summary>What the line is called in its section; the question itself when blank.</summary>
    public string? LineDescription { get; set; }
    public decimal? UnitCost { get; set; }
    public decimal UnitPrice { get; set; }

    public bool IsRequired { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// Somebody on a project without being on any one task of it: the foreman who runs the job, the
/// helper sent for the week. Task assignees are on the project too, through their tasks.
/// </summary>
public class ProjectAssignment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }

    public Guid ProjectId { get; set; }
    public Project? Project { get; set; }

    public Guid EmployeeId { get; set; }
    public Employee? Employee { get; set; }

    /// <summary>What they are there for: « Contremaître », « Aide pour la semaine ».</summary>
    public string? Role { get; set; }

    /// <summary>Done with this job: kept for the record, off the employee's list.</summary>
    public bool IsFinished { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
