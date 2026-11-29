using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class WageClassementProfileAddress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Line1",
                table: "PersonalProfiles",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Line2",
                table: "PersonalProfiles",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PostalCode",
                table: "PersonalProfiles",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClassificationLabel",
                table: "EmployeeWages",
                type: "character varying(250)",
                maxLength: 250,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ClassificationStepId",
                table: "EmployeeWages",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeWages_ClassificationStepId",
                table: "EmployeeWages",
                column: "ClassificationStepId");

            migrationBuilder.AddForeignKey(
                name: "FK_EmployeeWages_WageClassificationSteps_ClassificationStepId",
                table: "EmployeeWages",
                column: "ClassificationStepId",
                principalTable: "WageClassificationSteps",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_EmployeeWages_WageClassificationSteps_ClassificationStepId",
                table: "EmployeeWages");

            migrationBuilder.DropIndex(
                name: "IX_EmployeeWages_ClassificationStepId",
                table: "EmployeeWages");

            migrationBuilder.DropColumn(
                name: "Line1",
                table: "PersonalProfiles");

            migrationBuilder.DropColumn(
                name: "Line2",
                table: "PersonalProfiles");

            migrationBuilder.DropColumn(
                name: "PostalCode",
                table: "PersonalProfiles");

            migrationBuilder.DropColumn(
                name: "ClassificationLabel",
                table: "EmployeeWages");

            migrationBuilder.DropColumn(
                name: "ClassificationStepId",
                table: "EmployeeWages");
        }
    }
}
