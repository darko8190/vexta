using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class TenantRolesLeaveSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "TenantRoleId",
                table: "Employees",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<List<string>>(
                name: "LeaveRequestEmails",
                table: "BillingSettings",
                type: "text[]",
                nullable: false,
                defaultValueSql: "'{}'");

            migrationBuilder.AddColumn<List<Guid>>(
                name: "LeaveRequestEmployeeIds",
                table: "BillingSettings",
                type: "uuid[]",
                nullable: false,
                defaultValueSql: "'{}'");

            migrationBuilder.AddColumn<bool>(
                name: "LeaveRequestsEnabled",
                table: "BillingSettings",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.CreateTable(
                name: "TenantRoles",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    BaseRole = table.Column<int>(type: "integer", nullable: false),
                    Views = table.Column<List<string>>(type: "text[]", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TenantRoles", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Employees_TenantRoleId",
                table: "Employees",
                column: "TenantRoleId");

            migrationBuilder.CreateIndex(
                name: "IX_TenantRoles_TenantId",
                table: "TenantRoles",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Employees_TenantRoles_TenantRoleId",
                table: "Employees",
                column: "TenantRoleId",
                principalTable: "TenantRoles",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Employees_TenantRoles_TenantRoleId",
                table: "Employees");

            migrationBuilder.DropTable(
                name: "TenantRoles");

            migrationBuilder.DropIndex(
                name: "IX_Employees_TenantRoleId",
                table: "Employees");

            migrationBuilder.DropColumn(
                name: "TenantRoleId",
                table: "Employees");

            migrationBuilder.DropColumn(
                name: "LeaveRequestEmails",
                table: "BillingSettings");

            migrationBuilder.DropColumn(
                name: "LeaveRequestEmployeeIds",
                table: "BillingSettings");

            migrationBuilder.DropColumn(
                name: "LeaveRequestsEnabled",
                table: "BillingSettings");
        }
    }
}
