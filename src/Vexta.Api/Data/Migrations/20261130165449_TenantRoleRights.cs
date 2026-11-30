using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class TenantRoleRights : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<List<string>>(
                name: "Rights",
                table: "TenantRoles",
                type: "text[]",
                nullable: false,
                defaultValueSql: "'{}'");

            // The roles that could create, change and delete keep it, now on each of their views.
            migrationBuilder.Sql("""
                UPDATE "TenantRoles" r
                SET "Rights" = COALESCE((
                    SELECT array_agg(v || ':' || a)
                    FROM unnest(r."Views") AS v, unnest(ARRAY['creer','modifier','supprimer']) AS a
                ), '{}')
                WHERE r."BaseRole" = 4;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Rights",
                table: "TenantRoles");
        }
    }
}
