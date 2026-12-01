using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ContactNames : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ContactFirstName",
                table: "Suppliers",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ContactLastName",
                table: "Suppliers",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FirstName",
                table: "EmergencyContacts",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastName",
                table: "EmergencyContacts",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "LinkedClientId",
                table: "ClientContacts",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ClientContacts_LinkedClientId",
                table: "ClientContacts",
                column: "LinkedClientId");

            migrationBuilder.AddForeignKey(
                name: "FK_ClientContacts_Clients_LinkedClientId",
                table: "ClientContacts",
                column: "LinkedClientId",
                principalTable: "Clients",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ClientContacts_Clients_LinkedClientId",
                table: "ClientContacts");

            migrationBuilder.DropIndex(
                name: "IX_ClientContacts_LinkedClientId",
                table: "ClientContacts");

            migrationBuilder.DropColumn(
                name: "ContactFirstName",
                table: "Suppliers");

            migrationBuilder.DropColumn(
                name: "ContactLastName",
                table: "Suppliers");

            migrationBuilder.DropColumn(
                name: "FirstName",
                table: "EmergencyContacts");

            migrationBuilder.DropColumn(
                name: "LastName",
                table: "EmergencyContacts");

            migrationBuilder.DropColumn(
                name: "LinkedClientId",
                table: "ClientContacts");
        }
    }
}
