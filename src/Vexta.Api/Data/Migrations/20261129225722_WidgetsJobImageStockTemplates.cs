using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class WidgetsJobImageStockTemplates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "Budget",
                table: "ProjectTemplates",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "EstimatedHours",
                table: "ProjectTemplates",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "PricePolicyId",
                table: "ProjectTemplates",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "PriorityId",
                table: "ProjectTemplates",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ResponsibleEmployeeId",
                table: "ProjectTemplates",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WageClassificationId",
                table: "ProjectTemplates",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Details",
                table: "ProjectTemplateLines",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ImageMediaAssetId",
                table: "JobPostings",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "StockDeducted",
                table: "Invoices",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "DashboardWidgets",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    Title = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    Settings = table.Column<string>(type: "character varying(8000)", maxLength: 8000, nullable: false),
                    Size = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DashboardWidgets", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_JobPostings_ImageMediaAssetId",
                table: "JobPostings",
                column: "ImageMediaAssetId");

            migrationBuilder.CreateIndex(
                name: "IX_DashboardWidgets_TenantId_UserId_SortOrder",
                table: "DashboardWidgets",
                columns: new[] { "TenantId", "UserId", "SortOrder" });

            migrationBuilder.AddForeignKey(
                name: "FK_JobPostings_MediaAssets_ImageMediaAssetId",
                table: "JobPostings",
                column: "ImageMediaAssetId",
                principalTable: "MediaAssets",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_JobPostings_MediaAssets_ImageMediaAssetId",
                table: "JobPostings");

            migrationBuilder.DropTable(
                name: "DashboardWidgets");

            migrationBuilder.DropIndex(
                name: "IX_JobPostings_ImageMediaAssetId",
                table: "JobPostings");

            migrationBuilder.DropColumn(
                name: "Budget",
                table: "ProjectTemplates");

            migrationBuilder.DropColumn(
                name: "EstimatedHours",
                table: "ProjectTemplates");

            migrationBuilder.DropColumn(
                name: "PricePolicyId",
                table: "ProjectTemplates");

            migrationBuilder.DropColumn(
                name: "PriorityId",
                table: "ProjectTemplates");

            migrationBuilder.DropColumn(
                name: "ResponsibleEmployeeId",
                table: "ProjectTemplates");

            migrationBuilder.DropColumn(
                name: "WageClassificationId",
                table: "ProjectTemplates");

            migrationBuilder.DropColumn(
                name: "Details",
                table: "ProjectTemplateLines");

            migrationBuilder.DropColumn(
                name: "ImageMediaAssetId",
                table: "JobPostings");

            migrationBuilder.DropColumn(
                name: "StockDeducted",
                table: "Invoices");
        }
    }
}
