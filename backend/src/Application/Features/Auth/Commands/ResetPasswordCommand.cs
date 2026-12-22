using Application.Common;
using Application.Interfaces;
using Domain.Entities;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace Application.Features.Auth.Commands;

/// <summary>
/// Completes a password reset. The token is claimed atomically so it can
/// only be spent once; on success every existing session of the user is
/// revoked and any login lockout is cleared.
/// </summary>
public record ResetPasswordCommand(string Token, string NewPassword) : IRequest<Result>;

public class ResetPasswordCommandValidator : AbstractValidator<ResetPasswordCommand>
{
    public ResetPasswordCommandValidator()
    {
        RuleFor(x => x.Token).NotEmpty().MaximumLength(512);
        // Same rules as RegisterCommand.
        RuleFor(x => x.NewPassword).NotEmpty().MinimumLength(8).MaximumLength(128);
    }
}

public class ResetPasswordCommandHandler(
    IAppDbContext db,
    IPasswordHasher hasher,
    ILoginAttemptStore attempts)
    : IRequestHandler<ResetPasswordCommand, Result>
{
    public async Task<Result> Handle(ResetPasswordCommand request, CancellationToken ct)
    {
        var hash = PasswordResetToken.Hash(request.Token);
        var now = DateTime.UtcNow;

        var stored = await db.PasswordResetTokens
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (stored is null || !stored.IsUsable(now))
            return Result.Failure(AuthErrors.InvalidResetToken);

        // Claim the token; a parallel request with the same link loses.
        var claimed = await db.PasswordResetTokens
            .Where(t => t.Id == stored.Id && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), ct);
        if (claimed == 0)
            return Result.Failure(AuthErrors.InvalidResetToken);

        stored.User.PasswordHash = hasher.Hash(request.NewPassword);
        await db.SaveChangesAsync(ct);

        // Whoever knew the old password is signed out everywhere.
        await db.RefreshTokens
            .Where(t => t.UserId == stored.UserId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), ct);

        attempts.Clear(stored.User.Email);
        return Result.Success();
    }
}
