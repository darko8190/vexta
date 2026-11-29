using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class JobApplicationRecipients : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<List<string>>(
                name: "ApplicationEmails",
                table: "JobPostings",
                type: "text[]",
                nullable: true);

            migrationBuilder.AddColumn<List<Guid>>(
                name: "ApplicationEmployeeIds",
                table: "JobPostings",
                type: "uuid[]",
                nullable: true);

            migrationBuilder.AddColumn<List<string>>(
                name: "JobApplicationEmails",
                table: "BillingSettings",
                type: "text[]",
                nullable: false,
                defaultValueSql: "'{}'");

            migrationBuilder.AddColumn<List<Guid>>(
                name: "JobApplicationEmployeeIds",
                table: "BillingSettings",
                type: "uuid[]",
                nullable: false,
                defaultValueSql: "'{}'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ApplicationEmails",
                table: "JobPostings");

            migrationBuilder.DropColumn(
                name: "ApplicationEmployeeIds",
                table: "JobPostings");

            migrationBuilder.DropColumn(
                name: "JobApplicationEmails",
                table: "BillingSettings");

            migrationBuilder.DropColumn(
                name: "JobApplicationEmployeeIds",
                table: "BillingSettings");
        }
    }
}
