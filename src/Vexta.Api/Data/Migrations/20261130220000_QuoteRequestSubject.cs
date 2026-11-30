using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <summary>
    /// Adds the required « Cette demande concerne » question (an asset, an address, or both) just
    /// before the « Actif » question of every « Demande de soumission » form that has one and does
    /// not ask it yet. The page then shows the asset and address questions only for what was
    /// ticked. The asset question's help says it can now be described as well as picked. Data only.
    /// </summary>
    [DbContext(typeof(VextaDbContext))]
    [Migration("20261130220000_QuoteRequestSubject")]
    public partial class QuoteRequestSubject : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                DECLARE
                    f RECORD;
                    at integer;
                BEGIN
                    FOR f IN
                        SELECT t."Id", t."TenantId" FROM "FormTemplates" t
                        WHERE t."Title" = 'Demande de soumission' AND t."Kind" = 3
                          AND EXISTS (SELECT 1 FROM "FormFields" x WHERE x."FormTemplateId" = t."Id" AND x."Type" = 10)
                          AND NOT EXISTS (SELECT 1 FROM "FormFields" x WHERE x."FormTemplateId" = t."Id" AND x."Type" = 11)
                    LOOP
                        SELECT MIN(x."SortOrder") INTO at
                        FROM "FormFields" x WHERE x."FormTemplateId" = f."Id" AND x."Type" = 10;

                        UPDATE "FormFields" SET "SortOrder" = "SortOrder" + 1
                        WHERE "FormTemplateId" = f."Id" AND "SortOrder" >= at;

                        INSERT INTO "FormFields" ("Id", "TenantId", "FormTemplateId", "Label", "HelpText", "Type", "IsRequired", "Options", "Target", "SortOrder")
                        VALUES (gen_random_uuid(), f."TenantId", f."Id", 'Cette demande concerne', 'Un actif, une adresse, ou les deux.', 11, true, NULL, 0, at);

                        UPDATE "FormFields"
                        SET "HelpText" = 'Le véhicule, le bâtiment ou l''appareil visé : choisi dans votre dossier, ou décrit ici.'
                        WHERE "FormTemplateId" = f."Id" AND "Type" = 10
                          AND "HelpText" = 'Le véhicule, le bâtiment ou l''appareil visé, s''il est dans votre dossier.';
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
