using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddressCustomTypes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CustomTypeId",
                table: "Addresses",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AddressCustomTypes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AddressCustomTypes", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Addresses_CustomTypeId",
                table: "Addresses",
                column: "CustomTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_AddressCustomTypes_TenantId_Name",
                table: "AddressCustomTypes",
                columns: new[] { "TenantId", "Name" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_Addresses_AddressCustomTypes_CustomTypeId",
                table: "Addresses",
                column: "CustomTypeId",
                principalTable: "AddressCustomTypes",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Addresses_AddressCustomTypes_CustomTypeId",
                table: "Addresses");

            migrationBuilder.DropTable(
                name: "AddressCustomTypes");

            migrationBuilder.DropIndex(
                name: "IX_Addresses_CustomTypeId",
                table: "Addresses");

            migrationBuilder.DropColumn(
                name: "CustomTypeId",
                table: "Addresses");
        }
    }
}
