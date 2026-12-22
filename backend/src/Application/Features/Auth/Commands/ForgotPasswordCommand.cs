using System.Security.Cryptography;
using Application.Common;
using Application.Interfaces;
using Domain.Entities;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Application.Features.Auth.Commands;

/// <summary>
/// Starts a password reset: mints a one-time token and emails a reset link.
/// Always succeeds whether or not the email is registered, so the endpoint
/// can't be used to discover accounts.
/// </summary>
public record ForgotPasswordCommand(string Email) : IRequest<Result>;

public class ForgotPasswordCommandValidator : AbstractValidator<ForgotPasswordCommand>
{
    public ForgotPasswordCommandValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(254);
    }
}

public class ForgotPasswordCommandHandler(IAppDbContext db, IEmailService email)
    : IRequestHandler<ForgotPasswordCommand, Result>
{
    internal static readonly TimeSpan TokenTtl = TimeSpan.FromHours(1);

    public async Task<Result> Handle(ForgotPasswordCommand request, CancellationToken ct)
    {
        var normalized = request.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalized, ct);
        if (user is null) return Result.Success();

        var now = DateTime.UtcNow;

        // Only the newest link works: retire any earlier unused tokens.
        await db.PasswordResetTokens
            .Where(t => t.UserId == user.Id && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), ct);

        var plain = GenerateToken();
        var token = new PasswordResetToken
        {
            UserId = user.Id,
            TokenHash = PasswordResetToken.Hash(plain),
            ExpiresAt = now.Add(TokenTtl),
            CreatedAt = now,
        };
        db.PasswordResetTokens.Add(token);
        await db.SaveChangesAsync(ct);

        // Best-effort, like invitations: the token is persisted either way.
        try
        {
            await email.SendPasswordResetAsync(user.Email, user.FullName, plain, token.ExpiresAt, ct);
        }
        catch { /* swallow; the user can request another link */ }

        return Result.Success();
    }

    private static string GenerateToken()
    {
        Span<byte> bytes = stackalloc byte[32];
        RandomNumberGenerator.Fill(bytes);
        return Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');
    }
}
