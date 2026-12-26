using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDbContext<NotesDb>(o =>
    o.UseNpgsql(builder.Configuration.GetConnectionString("Notes")));
var secret = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(secret) || Encoding.UTF8.GetByteCount(secret) < 32)
    throw new InvalidOperationException("Jwt:Key must be set to a 32+ character secret in appsettings.json or user secrets.");
var jwtKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        IssuerSigningKey = jwtKey, ValidIssuer = "notes-api", ValidAudience = "notes-ui"
    };
});
builder.Services.AddAuthorization();
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();

using (var scope = app.Services.CreateScope())
    scope.ServiceProvider.GetRequiredService<NotesDb>().Database.Migrate();

var hasher = new PasswordHasher<User>();
var auth = app.MapGroup("/api/auth");

string Token(User user) => new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
{
    Subject = new ClaimsIdentity([new Claim("sub", user.Id.ToString())]),
    Issuer = "notes-api", Audience = "notes-ui",
    Expires = DateTime.UtcNow.AddHours(8),
    SigningCredentials = new SigningCredentials(jwtKey, SecurityAlgorithms.HmacSha256)
});

auth.MapPost("/register", async (Credentials c, NotesDb db) =>
{
    var email = c.Email?.Trim().ToLowerInvariant() ?? "";
    if (!email.Contains('@') || (c.Password?.Length ?? 0) < 8)
        return Results.BadRequest(new { error = "Enter a valid email and a password of 8+ characters." });
    if (await db.Users.AnyAsync(u => u.Email == email))
        return Results.Conflict(new { error = "That email is already registered." });
    var user = new User { Email = email };
    user.PasswordHash = hasher.HashPassword(user, c.Password!);
    db.Users.Add(user);
    await db.SaveChangesAsync();
    return Results.Ok(new { token = Token(user) });
});

auth.MapPost("/login", async (Credentials c, NotesDb db) =>
{
    var email = c.Email?.Trim().ToLowerInvariant() ?? "";
    var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);
    if (user is null || hasher.VerifyHashedPassword(user, user.PasswordHash, c.Password ?? "")
            == PasswordVerificationResult.Failed)
        return Results.Json(new { error = "Wrong email or password." }, statusCode: 401);
    return Results.Ok(new { token = Token(user) });
});

var notes = app.MapGroup("/api/notes").RequireAuthorization();

notes.MapGet("/", async (string? q, string? tag, ClaimsPrincipal me, NotesDb db) =>
{
    var userId = UserId(me);
    var query = db.Notes.AsNoTracking().Where(n => n.UserId == userId);
    if (!string.IsNullOrEmpty(tag)) query = query.Where(n => n.Tags.Contains(tag));
    if (!string.IsNullOrWhiteSpace(q))
    {
        var term = q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
        var pattern = $"%{term}%";
        query = query.Where(n => EF.Functions.ILike(n.Title, pattern)
                              || EF.Functions.ILike(n.Content, pattern));
    }
    return await query.OrderByDescending(n => n.UpdatedAt).ToListAsync();
});

notes.MapPost("/", async (NoteInput input, ClaimsPrincipal me, NotesDb db) =>
{
    if (Validate(input) is { } error) return error;
    var note = new Note { UserId = UserId(me), Tags = CleanTags(input.Tags), Title = input.Title!.Trim(), Content = input.Content ?? "", UpdatedAt = DateTime.UtcNow };
    db.Notes.Add(note);
    await db.SaveChangesAsync();
    return Results.Created($"/api/notes/{note.Id}", note);
});

notes.MapPut("/{id:int}", async (int id, NoteInput input, ClaimsPrincipal me, NotesDb db) =>
{
    if (Validate(input) is { } error) return error;
    var userId = UserId(me);
    var note = await db.Notes.SingleOrDefaultAsync(n => n.Id == id && n.UserId == userId);
    if (note is null) return Results.NotFound();
    note.Title = input.Title!.Trim();
    note.Content = input.Content ?? "";
    note.Tags = CleanTags(input.Tags);
    note.UpdatedAt = DateTime.UtcNow;
    await db.SaveChangesAsync();
    return Results.Ok(note);
});

notes.MapDelete("/{id:int}", async (int id, ClaimsPrincipal me, NotesDb db) =>
{
    var userId = UserId(me);
    return await db.Notes.Where(n => n.Id == id && n.UserId == userId).ExecuteDeleteAsync() == 0
        ? Results.NotFound()
        : Results.NoContent();
});

app.Run();

static IResult? Validate(NoteInput input) =>
    string.IsNullOrWhiteSpace(input.Title) || input.Title.Trim().Length > 200
        ? Results.BadRequest(new { error = "Title must be 1 to 200 characters." })
        : null;

static int UserId(ClaimsPrincipal me) => int.Parse(me.FindFirstValue("sub")!);

static List<string> CleanTags(string[]? tags) =>
    (tags ?? []).Select(t => t.Trim().ToLowerInvariant())
        .Where(t => t.Length is > 0 and <= 30).Distinct().Take(10).ToList();

record Credentials(string? Email, string? Password);
record NoteInput(string? Title, string? Content, string[]? Tags);

[Index(nameof(Email), IsUnique = true)]
class User
{
    public int Id { get; set; }
    public required string Email { get; set; }
    public string PasswordHash { get; set; } = "";
}

class Note
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public List<string> Tags { get; set; } = [];
    [MaxLength(200)] public required string Title { get; set; }
    public string Content { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

class NotesDb(DbContextOptions<NotesDb> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder model) =>
        model.Entity<Note>().HasOne<User>().WithMany().HasForeignKey(n => n.UserId);
    public DbSet<User> Users => Set<User>();
    public DbSet<Note> Notes => Set<Note>();
}
