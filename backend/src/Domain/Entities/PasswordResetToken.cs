using System.Security.Cryptography;
using System.Text;

namespace Domain.Entities;

/// <summary>
/// One-time "forgot password" token. Only the SHA-256 hash is stored, so a
/// database leak doesn't hand out working reset links. A token is spent on
/// first use and expires after a short TTL; requesting a new one
/// invalidates any earlier unused token for the same user.
/// </summary>
public class PasswordResetToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required Guid UserId { get; set; }
    public required string TokenHash { get; set; }
    public required DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UsedAt { get; set; }

    public User User { get; set; } = null!;

    public bool IsUsable(DateTime now) => UsedAt is null && now < ExpiresAt;

    public static string Hash(string plainToken) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(plainToken)));
}
