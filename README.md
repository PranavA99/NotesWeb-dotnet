# Notes app

React + TypeScript + Tailwind, ASP.NET Core (.NET 11) minimal API, PostgreSQL.

Needs: .NET 10 SDK, Node 22+, and Docker (or a local PostgreSQL).

1. Database: `docker compose up -d`
2. First time only, create the migration:
   `dotnet tool install --global dotnet-ef --version 10.0.0`
   then `cd backend && dotnet ef migrations add Initial`
3. API: `cd backend && dotnet run` (applies migrations on start)
4. UI: `cd frontend && npm install && npm run dev`

If you ran the first version, reset the database before step 2 with
`docker compose down -v`. This deletes the existing notes.

After changing a model, run `dotnet ef migrations add <Name>`.

Without Docker, create the database and user yourself and edit
`backend/appsettings.json`.

The database password and JWT key are for local development only.
Replace both, serve over HTTPS and rate limit login before deploying.
