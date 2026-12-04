using Vexta.Api.Domain;

namespace Vexta.Api.Features.Addresses;

public record AddressDto(
    Guid Id,
    Guid ClientId,
    string ClientName,
    AddressType Type,
    Guid? CustomTypeId,
    /// <summary>The company's own kind when there is one, else null: the web names the built-in ones.</summary>
    string? CustomTypeName,
    bool IsPrimary,
    string Line1,
    string? Line2,
    string City,
    string? Province,
    string PostalCode,
    string Country,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public record UpsertAddressRequest(
    Guid ClientId,
    AddressType Type,
    bool IsPrimary,
    string Line1,
    string? Line2,
    string City,
    string? Province,
    string PostalCode,
    string Country,
    /// <summary>One of the company's own kinds; given, <see cref="Type"/> is ignored and stored as Autre.</summary>
    Guid? CustomTypeId = null);

public record AddressCustomTypeDto(Guid Id, string Name, int AddressCount);

public record SaveAddressCustomTypeRequest(string Name);
