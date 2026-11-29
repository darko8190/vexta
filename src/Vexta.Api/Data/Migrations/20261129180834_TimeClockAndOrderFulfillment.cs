using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class TimeClockAndOrderFulfillment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "OrderLocalDelivery",
                table: "PublicPages",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "OrderPickup",
                table: "PublicPages",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "OrderShipping",
                table: "PublicPages",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<decimal>(
                name: "EstimatedHours",
                table: "Projects",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ProjectCategoryId",
                table: "ProjectAutoLines",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "AllowsLocalDelivery",
                table: "Products",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "AllowsPickup",
                table: "Products",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "AllowsShipping",
                table: "Products",
                type: "boolean",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Kind",
                table: "PricePolicies",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "ProjectInvoicesOnly",
                table: "InvoiceAutoFees",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "ClockPinHash",
                table: "Employees",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryAddress",
                table: "CustomerOrders",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Fulfillment",
                table: "CustomerOrders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "DefaultHourlyCost",
                table: "BillingSettings",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "HourlyRateMode",
                table: "BillingSettings",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<List<Guid>>(
                name: "InvoiceCcEmployeeIds",
                table: "BillingSettings",
                type: "uuid[]",
                nullable: false,
                defaultValueSql: "\'{}\'::uuid[]");

            migrationBuilder.AddColumn<List<Guid>>(
                name: "QuoteCcEmployeeIds",
                table: "BillingSettings",
                type: "uuid[]",
                nullable: false,
                defaultValueSql: "\'{}\'::uuid[]");

            migrationBuilder.CreateTable(
                name: "TimeClockDevices",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Location = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    InactivityMinutes = table.Column<int>(type: "integer", nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    KeyHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    FailedAttempts = table.Column<int>(type: "integer", nullable: false),
                    LockedUntil = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastUsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TimeClockDevices", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProjectAutoLines_ProjectCategoryId",
                table: "ProjectAutoLines",
                column: "ProjectCategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_Employees_TenantId_ClockPinHash",
                table: "Employees",
                columns: new[] { "TenantId", "ClockPinHash" },
                unique: true,
                filter: "\"ClockPinHash\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_TimeClockDevices_KeyHash",
                table: "TimeClockDevices",
                column: "KeyHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TimeClockDevices_TenantId",
                table: "TimeClockDevices",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_ProjectAutoLines_ProjectCategories_ProjectCategoryId",
                table: "ProjectAutoLines",
                column: "ProjectCategoryId",
                principalTable: "ProjectCategories",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
            // A policy saved with bands priced by them: it is a « paliers » policy.
            migrationBuilder.Sql("""UPDATE "PricePolicies" SET "Kind" = 1 WHERE EXISTS (SELECT 1 FROM "PricePolicyTiers" t WHERE t."PricePolicyId" = "PricePolicies"."Id")""");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ProjectAutoLines_ProjectCategories_ProjectCategoryId",
                table: "ProjectAutoLines");

            migrationBuilder.DropTable(
                name: "TimeClockDevices");

            migrationBuilder.DropIndex(
                name: "IX_ProjectAutoLines_ProjectCategoryId",
                table: "ProjectAutoLines");

            migrationBuilder.DropIndex(
                name: "IX_Employees_TenantId_ClockPinHash",
                table: "Employees");

            migrationBuilder.DropColumn(
                name: "OrderLocalDelivery",
                table: "PublicPages");

            migrationBuilder.DropColumn(
                name: "OrderPickup",
                table: "PublicPages");

            migrationBuilder.DropColumn(
                name: "OrderShipping",
                table: "PublicPages");

            migrationBuilder.DropColumn(
                name: "EstimatedHours",
                table: "Projects");

            migrationBuilder.DropColumn(
                name: "ProjectCategoryId",
                table: "ProjectAutoLines");

            migrationBuilder.DropColumn(
                name: "AllowsLocalDelivery",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "AllowsPickup",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "AllowsShipping",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "Kind",
                table: "PricePolicies");

            migrationBuilder.DropColumn(
                name: "ProjectInvoicesOnly",
                table: "InvoiceAutoFees");

            migrationBuilder.DropColumn(
                name: "ClockPinHash",
                table: "Employees");

            migrationBuilder.DropColumn(
                name: "DeliveryAddress",
                table: "CustomerOrders");

            migrationBuilder.DropColumn(
                name: "Fulfillment",
                table: "CustomerOrders");

            migrationBuilder.DropColumn(
                name: "DefaultHourlyCost",
                table: "BillingSettings");

            migrationBuilder.DropColumn(
                name: "HourlyRateMode",
                table: "BillingSettings");

            migrationBuilder.DropColumn(
                name: "InvoiceCcEmployeeIds",
                table: "BillingSettings");

            migrationBuilder.DropColumn(
                name: "QuoteCcEmployeeIds",
                table: "BillingSettings");
        }
    }
}
