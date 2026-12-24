using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ShopAccounts.Api.Data;
using ShopAccounts.Api.Models;

namespace ShopAccounts.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class SyncController : ControllerBase
{
    private readonly ShopDbContext _db;

    public SyncController(ShopDbContext db)
    {
        _db = db;
    }

    public record OpeningDto(
        decimal Cash,
        decimal Stock,
        decimal Debt,
        decimal Recv,
        decimal Issued,
        DateTime UpdatedAt
    );

    public record EntryDto(
        string Id,
        string Type,
        string Date,
        decimal Amount,
        decimal Paid,
        decimal Cost,
        decimal? SaleCash,
        bool ReduceDebt,
        string Memo,
        string Supplier,
        string CheckNo,
        bool IsDeleted,
        DateTime CreatedAt,
        DateTime UpdatedAt
    );

    public record SyncRequest(
        OpeningDto? Opening,
        List<EntryDto>? Entries,
        bool ResetAll = false
    );

    public record SyncResponse(
        OpeningDto Opening,
        List<EntryDto> Entries,
        DateTime ServerTime
    );

    [HttpGet("health")]
    public IActionResult Health() => Ok(new { status = "ok", serverTime = DateTime.UtcNow });

    [HttpGet("state")]
    public async Task<ActionResult<SyncResponse>> GetState()
    {
        return Ok(await BuildStateAsync());
    }

    [HttpPost]
    public async Task<ActionResult<SyncResponse>> Sync([FromBody] SyncRequest request)
    {
        await using var tx = await _db.Database.BeginTransactionAsync();

        if (request.ResetAll)
        {
            await _db.Entries.ExecuteDeleteAsync();
            await _db.OpeningBalances.ExecuteDeleteAsync();
        }

        if (request.Opening is not null)
        {
            var existingOpening = await _db.OpeningBalances.FirstOrDefaultAsync(x => x.Id == 1);
            if (existingOpening is null)
            {
                _db.OpeningBalances.Add(new OpeningBalance
                {
                    Id = 1,
                    Cash = request.Opening.Cash,
                    Stock = request.Opening.Stock,
                    Debt = request.Opening.Debt,
                    Recv = request.Opening.Recv,
                    Issued = request.Opening.Issued,
                    UpdatedAt = request.Opening.UpdatedAt
                });
            }
            else if (request.Opening.UpdatedAt >= existingOpening.UpdatedAt)
            {
                existingOpening.Cash = request.Opening.Cash;
                existingOpening.Stock = request.Opening.Stock;
                existingOpening.Debt = request.Opening.Debt;
                existingOpening.Recv = request.Opening.Recv;
                existingOpening.Issued = request.Opening.Issued;
                existingOpening.UpdatedAt = request.Opening.UpdatedAt;
            }
        }

        if (request.Entries is { Count: > 0 })
        {
            var incomingIds = request.Entries.Select(e => e.Id).ToList();
            var existingMap = await _db.Entries
                .Where(e => incomingIds.Contains(e.Id))
                .ToDictionaryAsync(e => e.Id);

            foreach (var dto in request.Entries)
            {
                if (existingMap.TryGetValue(dto.Id, out var existing))
                {
                    if (dto.UpdatedAt >= existing.UpdatedAt)
                    {
                        existing.Type = dto.Type;
                        existing.Date = dto.Date;
                        existing.Amount = dto.Amount;
                        existing.Paid = dto.Paid;
                        existing.Cost = dto.Cost;
                        existing.SaleCash = dto.SaleCash;
                        existing.ReduceDebt = dto.ReduceDebt;
                        existing.Memo = dto.Memo;
                        existing.Supplier = dto.Supplier;
                        existing.CheckNo = dto.CheckNo;
                        existing.IsDeleted = dto.IsDeleted;
                        existing.UpdatedAt = dto.UpdatedAt;
                    }
                }
                else
                {
                    _db.Entries.Add(new ShopEntry
                    {
                        Id = dto.Id,
                        Type = dto.Type,
                        Date = dto.Date,
                        Amount = dto.Amount,
                        Paid = dto.Paid,
                        Cost = dto.Cost,
                        SaleCash = dto.SaleCash,
                        ReduceDebt = dto.ReduceDebt,
                        Memo = dto.Memo,
                        Supplier = dto.Supplier,
                        CheckNo = dto.CheckNo,
                        IsDeleted = dto.IsDeleted,
                        CreatedAt = dto.CreatedAt,
                        UpdatedAt = dto.UpdatedAt
                    });
                }
            }
        }

        await _db.SaveChangesAsync();
        await tx.CommitAsync();

        return Ok(await BuildStateAsync());
    }

    private async Task<SyncResponse> BuildStateAsync()
    {
        var opening = await _db.OpeningBalances.AsNoTracking().FirstOrDefaultAsync(x => x.Id == 1);
        var openingDto = opening is null
            ? new OpeningDto(0, 0, 0, 0, 0, DateTime.MinValue)
            : new OpeningDto(opening.Cash, opening.Stock, opening.Debt, opening.Recv, opening.Issued, opening.UpdatedAt);

        var entries = await _db.Entries
            .AsNoTracking()
            .Where(e => !e.IsDeleted)
            .OrderBy(e => e.Date)
            .ThenBy(e => e.CreatedAt)
            .Select(e => new EntryDto(
                e.Id,
                e.Type,
                e.Date,
                e.Amount,
                e.Paid,
                e.Cost,
                e.SaleCash,
                e.ReduceDebt,
                e.Memo,
                e.Supplier,
                e.CheckNo,
                e.IsDeleted,
                e.CreatedAt,
                e.UpdatedAt))
            .ToListAsync();

        return new SyncResponse(openingDto, entries, DateTime.UtcNow);
    }
}
