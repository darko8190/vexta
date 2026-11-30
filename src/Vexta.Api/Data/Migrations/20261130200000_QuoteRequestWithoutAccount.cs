using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <summary>
    /// Opens every « Demande de soumission » form to visitors without a Vexta account. Somebody
    /// signed in still files it on their record; otherwise the office's « Créer une soumission »
    /// opens a prospect from the answers. Data only.
    /// </summary>
    [DbContext(typeof(VextaDbContext))]
    [Migration("20261130200000_QuoteRequestWithoutAccount")]
    public partial class QuoteRequestWithoutAccount : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "FormTemplates" SET "RequiresIdentification" = false
                WHERE "Kind" = 3 AND "Title" = 'Demande de soumission';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                UPDATE "FormTemplates" SET "RequiresIdentification" = true
                WHERE "Kind" = 3 AND "Title" = 'Demande de soumission';
                """);
        }
    }
}
