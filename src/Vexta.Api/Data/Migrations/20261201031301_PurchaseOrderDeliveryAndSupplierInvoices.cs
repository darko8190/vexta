using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class PurchaseOrderDeliveryAndSupplierInvoices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ClientId",
                table: "PurchaseOrders",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryCity",
                table: "PurchaseOrders",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryCountry",
                table: "PurchaseOrders",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryLine1",
                table: "PurchaseOrders",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryNote",
                table: "PurchaseOrders",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "DeliveryPlace",
                table: "PurchaseOrders",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryPostalCode",
                table: "PurchaseOrders",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryProvince",
                table: "PurchaseOrders",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "DeliveryWarehouseId",
                table: "PurchaseOrders",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "DesiredOn",
                table: "PurchaseOrders",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ExpectedSubtotal",
                table: "PurchaseOrders",
                type: "numeric(14,2)",
                precision: 14,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ResponsibleEmployeeId",
                table: "PurchaseOrders",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "SupplierInvoices",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    SupplierId = table.Column<Guid>(type: "uuid", nullable: false),
                    PurchaseOrderId = table.Column<Guid>(type: "uuid", nullable: true),
                    Number = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    InvoicedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    DueOn = table.Column<DateOnly>(type: "date", nullable: true),
                    Subtotal = table.Column<decimal>(type: "numeric(14,2)", precision: 14, scale: 2, nullable: false),
                    Taxes = table.Column<decimal>(type: "numeric(14,2)", precision: 14, scale: 2, nullable: false),
                    PaidOn = table.Column<DateOnly>(type: "date", nullable: true),
                    MediaAssetId = table.Column<Guid>(type: "uuid", nullable: true),
                    Note = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SupplierInvoices", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SupplierInvoices_MediaAssets_MediaAssetId",
                        column: x => x.MediaAssetId,
                        principalTable: "MediaAssets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_SupplierInvoices_PurchaseOrders_PurchaseOrderId",
                        column: x => x.PurchaseOrderId,
                        principalTable: "PurchaseOrders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_SupplierInvoices_Suppliers_SupplierId",
                        column: x => x.SupplierId,
                        principalTable: "Suppliers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseOrders_ClientId",
                table: "PurchaseOrders",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseOrders_DeliveryWarehouseId",
                table: "PurchaseOrders",
                column: "DeliveryWarehouseId");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseOrders_ResponsibleEmployeeId",
                table: "PurchaseOrders",
                column: "ResponsibleEmployeeId");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierInvoices_MediaAssetId",
                table: "SupplierInvoices",
                column: "MediaAssetId");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierInvoices_PurchaseOrderId",
                table: "SupplierInvoices",
                column: "PurchaseOrderId");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierInvoices_SupplierId",
                table: "SupplierInvoices",
                column: "SupplierId");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierInvoices_TenantId_SupplierId",
                table: "SupplierInvoices",
                columns: new[] { "TenantId", "SupplierId" });

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseOrders_Clients_ClientId",
                table: "PurchaseOrders",
                column: "ClientId",
                principalTable: "Clients",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseOrders_Employees_ResponsibleEmployeeId",
                table: "PurchaseOrders",
                column: "ResponsibleEmployeeId",
                principalTable: "Employees",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseOrders_Warehouses_DeliveryWarehouseId",
                table: "PurchaseOrders",
                column: "DeliveryWarehouseId",
                principalTable: "Warehouses",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseOrders_Clients_ClientId",
                table: "PurchaseOrders");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseOrders_Employees_ResponsibleEmployeeId",
                table: "PurchaseOrders");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseOrders_Warehouses_DeliveryWarehouseId",
                table: "PurchaseOrders");

            migrationBuilder.DropTable(
                name: "SupplierInvoices");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseOrders_ClientId",
                table: "PurchaseOrders");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseOrders_DeliveryWarehouseId",
                table: "PurchaseOrders");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseOrders_ResponsibleEmployeeId",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "ClientId",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryCity",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryCountry",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryLine1",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryNote",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryPlace",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryPostalCode",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryProvince",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DeliveryWarehouseId",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "DesiredOn",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "ExpectedSubtotal",
                table: "PurchaseOrders");

            migrationBuilder.DropColumn(
                name: "ResponsibleEmployeeId",
                table: "PurchaseOrders");
        }
    }
}
