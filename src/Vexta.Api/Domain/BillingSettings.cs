namespace Vexta.Api.Domain;

/// <summary>
/// What a company must decide before it can invoice anyone: how its invoices are numbered, what
/// tax it charges, when it expects to be paid and what it prints at the bottom.
///
/// The row existing is what says the company has been through this once. That is the gate on
/// creating an invoice — not a guess at whether the fields look filled, because several of them
/// are legitimately empty: a supplier under the registration threshold has no GST number, and
/// saying so is a decision too.
/// </summary>
public class BillingSettings
{
    /// <summary>The key: one set of settings per company, no id of its own.</summary>
    public Guid TenantId { get; set; }
    public Tenant? Tenant { get; set; }

    /// <summary>Registration numbers, printed on the invoice. Empty when not registered.</summary>
    public string? GstNumber { get; set; }
    public string? QstNumber { get; set; }

    /// <summary>
    /// The RBQ licence, printed under the company's address. Required on a construction
    /// invoice in Québec and meaningless everywhere else, which is why it is optional.
    /// </summary>
    public string? RbqNumber { get; set; }

    /// <summary>Rates in percent, applied to a new line by default. Québec: 5 and 9.975.</summary>
    public decimal GstRate { get; set; } = 5m;
    public decimal QstRate { get; set; } = 9.975m;

    /// <summary>
    /// What the company bills in. It lives here rather than on each invoice form: a company
    /// bills in one currency, and a field asked once per invoice is a field nobody changes and
    /// anybody can get wrong. Each invoice still stores the answer that was in force when it
    /// was issued, so a currency change never rewrites what was already sent.
    /// </summary>
    public string Currency { get; set; } = "CAD";

    /// <summary>F-0001. The prefix is the company's, the counter is ours.</summary>
    public string InvoicePrefix { get; set; } = "F";

    /// <summary>
    /// The next number to hand out, not a count of what exists: deleting an invoice must never
    /// give its number to another one. An invoice number is a reference people quote.
    /// </summary>
    public int NextInvoiceNumber { get; set; } = 1;

    /// <summary>
    /// NC-0001. A credit note is numbered from its own counter: sharing the invoices' would
    /// leave holes in the invoice sequence, and a gap there is the first thing an auditor asks
    /// about.
    /// </summary>
    public string CreditPrefix { get; set; } = "NC";

    /// <summary>Same rule as the invoices': never reused, even after a deletion.</summary>
    public int NextCreditNumber { get; set; } = 1;

    /// <summary>
    /// What an hour of labour is charged at by default. The starting point for a Main-d'œuvre
    /// line, not a ceiling — a line can always be priced differently.
    /// </summary>
    public decimal? DefaultHourlyRate { get; set; }

    /// <summary>What an hour of labour costs the company, for the projects' costs and profit.</summary>
    public decimal? DefaultHourlyCost { get; set; }

    /// <summary>A fixed rate, or the selling rate of each employee's classification step.</summary>
    public HourlyRateMode HourlyRateMode { get; set; } = HourlyRateMode.Fixe;

    /// <summary>Employees copied on every invoice sent, and on its reminders.</summary>
    public List<Guid> InvoiceCcEmployeeIds { get; set; } = [];

    /// <summary>Employees copied on every quote sent, and on its reminders.</summary>
    public List<Guid> QuoteCcEmployeeIds { get; set; } = [];

    /// <summary>
    /// Who is told of each job application, by default: addresses typed in, and employees. Both
    /// empty means the company's own courriel. A posting can name its own instead.
    /// </summary>
    public List<string> JobApplicationEmails { get; set; } = [];
    public List<Guid> JobApplicationEmployeeIds { get; set; } = [];

    /// <summary>
    /// Whether employees may ask for leave here. Off, « Mes demandes de congés » leaves their
    /// menu and the API refuses new requests.
    /// </summary>
    public bool LeaveRequestsEnabled { get; set; } = true;

    /// <summary>Who is e-mailed each new leave request. Both empty: the company's own courriel.</summary>
    public List<string> LeaveRequestEmails { get; set; } = [];
    public List<Guid> LeaveRequestEmployeeIds { get; set; } = [];

    /// <summary>How the crew records its hours on a job: typed in, or punched. Paramètres › Projets.</summary>
    public LabourEntryMode LabourMode { get; set; } = LabourEntryMode.Manuel;

    /// <summary>Set once Basse, Moyenne and Haute were given to the company, so deleting them sticks.</summary>
    public bool ProjectPrioritiesSeeded { get; set; }

    /// <summary>How the crew reports its work on an assignment: freely, or through the work form.</summary>
    public AssignmentEntryMode AssignmentMode { get; set; } = AssignmentEntryMode.Libre;

    /// <summary>
    /// How a purchase price becomes a selling price here. Both conventions are called "la
    /// marge" on site and they give different numbers, so the company says which one it means
    /// once rather than per product.
    /// </summary>
    public MarginMode MarginMode { get; set; } = MarginMode.Multiplication;

    /// <summary>When the company picked the convention itself. Null: still on the default, nothing chosen.</summary>
    public DateTimeOffset? MarginModeChosenAt { get; set; }

    /// <summary>The policy used by a project or an invoice that names none.</summary>
    public Guid? DefaultPricePolicyId { get; set; }
    public PricePolicy? DefaultPricePolicy { get; set; }

    /// <summary>Days between issue and due date, used to fill the date in.</summary>
    public int PaymentTermsDays { get; set; } = 30;

    /// <summary>
    /// The subject and the message an invoice is emailed with, with fields like {{numero}}
    /// filled in at send time. Null means "use the built-in wording", which is why neither is
    /// defaulted to a copy of it: a company that never touched this screen should get the
    /// improved default wording rather than a frozen snapshot of today's.
    /// </summary>
    public string? InvoiceEmailSubject { get; set; }
    public string? InvoiceEmailBody { get; set; }

    /// <summary>
    /// The same for a quote, with its own fields (validity, the way to accept). Null means the
    /// built-in wording, for the same reason as the invoice's.
    /// </summary>
    public string? QuoteEmailSubject { get; set; }
    public string? QuoteEmailBody { get; set; }

    /// <summary>Payment conditions, as printed.</summary>
    public string? Terms { get; set; }

    /// <summary>
    /// The conditions printed on a quote above the signature: warranty, delays, exclusions.
    /// Separate from <see cref="Terms"/>, which are payment conditions and belong to invoices.
    /// </summary>
    public string? QuoteTerms { get; set; }

    /// <summary>
    /// What the client may do straight from the quote's email, without an account: approve it,
    /// ask for a change, refuse it. Each one a button in the message; none, and the email only
    /// carries the PDF.
    /// </summary>
    public bool QuoteEmailCanApprove { get; set; } = true;
    public bool QuoteEmailCanRequestChange { get; set; } = true;
    public bool QuoteEmailCanRefuse { get; set; } = true;

    /// <summary>
    /// Days after a quote is emailed without an answer before Vexta sends the reminder on its
    /// own. Null for never: an email in the company's name only goes out by itself once the
    /// company has asked for it.
    /// </summary>
    public int? QuoteReminderDays { get; set; }

    /// <summary>
    /// Days past an invoice's due date before Vexta reminds the client on its own, while money
    /// is still owed. Null for never, for the same reason as the quote's.
    /// </summary>
    public int? InvoiceReminderDays { get; set; }

    /// <summary>
    /// How many reminders a quote gets per sending, each <see cref="QuoteReminderDays"/> days
    /// after the one before. One by default: a second unasked-for email is the company's call.
    /// </summary>
    public int QuoteReminderCount { get; set; } = 1;

    /// <summary>The same for an unpaid invoice, spaced by <see cref="InvoiceReminderDays"/>.</summary>
    public int InvoiceReminderCount { get; set; } = 1;

    /// <summary>The line at the bottom: late fees, how to pay, a thank you.</summary>
    public string? FooterNote { get; set; }

    /// <summary>
    /// When the company last saved its billing card — its taxes, its numbering, its terms.
    ///
    /// This, not the row existing, is what unlocks invoicing. The row is now created by other
    /// screens too (an hourly rate, a margin mode), and letting any of them stand in for
    /// "we have settled our taxes" would put guessed Québec rates on a real invoice from a
    /// company that never looked at them.
    /// </summary>
    public DateTimeOffset? ConfiguredAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
