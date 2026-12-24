using System.ComponentModel.DataAnnotations;

namespace ShopAccounts.Api.Models;

public class ShopEntry
{
    [Key]
    [MaxLength(100)]
    public string Id { get; set; } = string.Empty;

    [Required]
    [MaxLength(32)]
    public string Type { get; set; } = string.Empty;

    [Required]
    [MaxLength(16)]
    public string Date { get; set; } = string.Empty;

    public decimal Amount { get; set; }
    public decimal Paid { get; set; }
    public decimal Cost { get; set; }
    public decimal? SaleCash { get; set; }
    public bool ReduceDebt { get; set; }

    [MaxLength(500)]
    public string Memo { get; set; } = string.Empty;

    [MaxLength(200)]
    public string Supplier { get; set; } = string.Empty;

    [MaxLength(200)]
    public string CheckNo { get; set; } = string.Empty;

    public bool IsDeleted { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
