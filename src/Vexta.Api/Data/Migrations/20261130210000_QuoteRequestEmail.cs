using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <summary>
    /// Adds a required « Courriel » question right under « Nom » in every « Demande de soumission »
    /// form that has no e-mail question yet, pointed at the client's e-mail so it fills itself from
    /// the account and reaches the prospect made from the request. Data only.
    /// </summary>
    [DbContext(typeof(VextaDbContext))]
    [Migration("20261130210000_QuoteRequestEmail")]
    public partial class QuoteRequestEmail : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                DECLARE
                    f RECORD;
                    after integer;
                BEGIN
                    FOR f IN
                        SELECT t."Id", t."TenantId" FROM "FormTemplates" t
                        WHERE t."Title" = 'Demande de soumission' AND t."Kind" = 3
                          AND NOT EXISTS (SELECT 1 FROM "FormFields" x
                                          WHERE x."FormTemplateId" = t."Id" AND (x."Target" = 4 OR x."Type" = 7))
                    LOOP
                        SELECT COALESCE(MAX(x."SortOrder"), -1) INTO after
                        FROM "FormFields" x WHERE x."FormTemplateId" = f."Id" AND x."Target" = 2;

                        UPDATE "FormFields" SET "SortOrder" = "SortOrder" + 1
                        WHERE "FormTemplateId" = f."Id" AND "SortOrder" > after;

                        INSERT INTO "FormFields" ("Id", "TenantId", "FormTemplateId", "Label", "HelpText", "Type", "IsRequired", "Options", "Target", "SortOrder")
                        VALUES (gen_random_uuid(), f."TenantId", f."Id", 'Courriel', NULL, 7, true, NULL, 4, after + 1);
                    END LOOP;
                END $$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The question stays: answers already given to it would lose their question.
        }
    }
}
