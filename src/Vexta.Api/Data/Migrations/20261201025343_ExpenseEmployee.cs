using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Vexta.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ExpenseEmployee : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "ProjectId",
                table: "ProjectExpenses",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<Guid>(
                name: "EmployeeId",
                table: "ProjectExpenses",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProjectExpenses_EmployeeId",
                table: "ProjectExpenses",
                column: "EmployeeId");

            migrationBuilder.AddForeignKey(
                name: "FK_ProjectExpenses_Employees_EmployeeId",
                table: "ProjectExpenses",
                column: "EmployeeId",
                principalTable: "Employees",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ProjectExpenses_Employees_EmployeeId",
                table: "ProjectExpenses");

            migrationBuilder.DropIndex(
                name: "IX_ProjectExpenses_EmployeeId",
                table: "ProjectExpenses");

            migrationBuilder.DropColumn(
                name: "EmployeeId",
                table: "ProjectExpenses");

            migrationBuilder.AlterColumn<Guid>(
                name: "ProjectId",
                table: "ProjectExpenses",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
