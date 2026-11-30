using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class CvCredentials : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<List<Guid>>(
                name: "MoreMediaAssetIds",
                table: "EmployeeCredentials",
                type: "uuid[]",
                nullable: false,
                defaultValueSql: "'{}'");

            migrationBuilder.AddColumn<Guid>(
                name: "PersonalCredentialId",
                table: "EmployeeCredentials",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PersonalPhotoKey",
                table: "EmployeeCredentials",
                type: "character varying(400)",
                maxLength: 400,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PersonalCredentials",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<int>(type: "integer", nullable: false),
                    Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    StartedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    EndedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    Note = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    PhotoMediaAssetIds = table.Column<List<Guid>>(type: "uuid[]", nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PersonalCredentials", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PersonalCredentials_PersonalProfiles_UserId",
                        column: x => x.UserId,
                        principalTable: "PersonalProfiles",
                        principalColumn: "UserId",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeCredentials_PersonalCredentialId",
                table: "EmployeeCredentials",
                column: "PersonalCredentialId");

            migrationBuilder.CreateIndex(
                name: "IX_PersonalCredentials_UserId_SortOrder",
                table: "PersonalCredentials",
                columns: new[] { "UserId", "SortOrder" });

            // The old free-text list, one card per line, so nobody's CV loses what they had
            // typed. "Carte" for all of them: the column was titled "Cartes et compétences".
            migrationBuilder.Sql("""
                INSERT INTO "PersonalCredentials"
                    ("Id", "UserId", "Kind", "Name", "PhotoMediaAssetIds", "SortOrder", "UpdatedAt")
                SELECT gen_random_uuid(), p."UserId", 2, left(btrim(s.line), 200), '{}', s.ord - 1, now()
                FROM "PersonalProfiles" p,
                     LATERAL unnest(string_to_array(replace(p."Skills", chr(13), ''), chr(10))) WITH ORDINALITY AS s(line, ord)
                WHERE p."Skills" IS NOT NULL AND btrim(s.line) <> '';

                UPDATE "PersonalProfiles" SET "Skills" = NULL WHERE "Skills" IS NOT NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PersonalCredentials");

            migrationBuilder.DropIndex(
                name: "IX_EmployeeCredentials_PersonalCredentialId",
                table: "EmployeeCredentials");

            migrationBuilder.DropColumn(
                name: "MoreMediaAssetIds",
                table: "EmployeeCredentials");

            migrationBuilder.DropColumn(
                name: "PersonalCredentialId",
                table: "EmployeeCredentials");

            migrationBuilder.DropColumn(
                name: "PersonalPhotoKey",
                table: "EmployeeCredentials");
        }
    }
}
