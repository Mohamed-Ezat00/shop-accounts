using Microsoft.EntityFrameworkCore;
using ShopAccounts.Api.Models;

namespace ShopAccounts.Api.Data;

public class ShopDbContext : DbContext
{
    public ShopDbContext(DbContextOptions<ShopDbContext> options) : base(options)
    {
    }

    public DbSet<ShopEntry> Entries => Set<ShopEntry>();
    public DbSet<OpeningBalance> OpeningBalances => Set<OpeningBalance>();
}
