using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <summary>
    /// Reshapes every « Demande de soumission » form still as it was made: the person's first
    /// name, name and telephone first, then the work and the asset it is on, then the work site in full — street,
    /// apartment, city, province, postal code and country — each pointed at the account's address
    /// so it fills itself. Data only. A form whose questions were already changed (it has a name
    /// or address question, or no « Adresse des travaux » left as plain text) is left alone;
    /// questions a company added keep their order, after these.
    /// </summary>
    [DbContext(typeof(VextaDbContext))]
    [Migration("20261130180000_QuoteRequestPersonAndAddress")]
    public partial class QuoteRequestPersonAndAddress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$
                DECLARE
                    f RECORD;
                    provinces text := E'Alberta\nColombie-Britannique\nÎle-du-Prince-Édouard\nManitoba\nNouveau-Brunswick\nNouvelle-Écosse\nNunavut\nOntario\nQuébec\nSaskatchewan\nTerre-Neuve-et-Labrador\nTerritoires du Nord-Ouest\nYukon';
                BEGIN
                    FOR f IN
                        SELECT t."Id", t."TenantId" FROM "FormTemplates" t
                        WHERE t."Title" = 'Demande de soumission' AND t."Kind" = 3
                          AND EXISTS (SELECT 1 FROM "FormFields" x
                                      WHERE x."FormTemplateId" = t."Id" AND x."Label" = 'Adresse des travaux' AND x."Target" = 0)
                          AND NOT EXISTS (SELECT 1 FROM "FormFields" x
                                          WHERE x."FormTemplateId" = t."Id" AND (x."Target" IN (1, 2) OR x."Target" BETWEEN 15 AND 20))
                    LOOP
                        UPDATE "FormFields" SET "SortOrder" = "SortOrder" + 100 WHERE "FormTemplateId" = f."Id";

                        UPDATE "FormFields" SET "SortOrder" = 2 WHERE "FormTemplateId" = f."Id" AND "Target" = 5;
                        UPDATE "FormFields" SET "SortOrder" = 3 WHERE "FormTemplateId" = f."Id" AND "Label" = 'Travaux à faire';
                        UPDATE "FormFields" SET "SortOrder" = 5, "Target" = 15, "HelpText" = 'Le numéro et la rue.'
                        WHERE "FormTemplateId" = f."Id" AND "Label" = 'Adresse des travaux' AND "Target" = 0;
                        UPDATE "FormFields" SET "SortOrder" = 11 WHERE "FormTemplateId" = f."Id" AND "Label" = 'Date souhaitée';
                        UPDATE "FormFields" SET "SortOrder" = 12 WHERE "FormTemplateId" = f."Id" AND "Label" = 'Budget approximatif';

                        INSERT INTO "FormFields" ("Id", "TenantId", "FormTemplateId", "Label", "HelpText", "Type", "IsRequired", "Options", "Target", "SortOrder")
                        VALUES
                            (gen_random_uuid(), f."TenantId", f."Id", 'Prénom', NULL, 0, true, NULL, 1, 0),
                            (gen_random_uuid(), f."TenantId", f."Id", 'Nom', NULL, 0, true, NULL, 2, 1),
                            (gen_random_uuid(), f."TenantId", f."Id", 'Actif', 'Le véhicule, le bâtiment ou l''appareil visé, s''il est dans votre dossier.', 10, false, NULL, 0, 4),
                            (gen_random_uuid(), f."TenantId", f."Id", 'Appartement ou bureau', NULL, 0, false, NULL, 16, 6),
                            (gen_random_uuid(), f."TenantId", f."Id", 'Ville', NULL, 0, false, NULL, 17, 7),
                            (gen_random_uuid(), f."TenantId", f."Id", 'Province', NULL, 4, false, provinces, 18, 8),
                            (gen_random_uuid(), f."TenantId", f."Id", 'Code postal', NULL, 0, false, NULL, 19, 9),
                            (gen_random_uuid(), f."TenantId", f."Id", 'Pays', NULL, 0, false, NULL, 20, 10);
                    END LOOP;
                END $$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The questions stay: answers already given to them would lose their question.
        }
    }
}
