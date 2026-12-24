using System.ComponentModel.DataAnnotations;

namespace ShopAccounts.Api.Models;

public class OpeningBalance
{
    [Key]
    public int Id { get; set; } = 1;

    public decimal Cash { get; set; }
    public decimal Stock { get; set; }
    public decimal Debt { get; set; }
    public decimal Recv { get; set; }
    public decimal Issued { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
