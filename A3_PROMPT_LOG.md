# Prompt Log & Critique — Assignment 3 (Database Application)

**Student:** Mike Zhao · **Assignment ID:** assignment-3 · **Rubric:** 1.0.0
**Coding agent:** Viber · **Reviewer:** I tested each step on `localhost:3000` and in Docker; Claude acted as a second reviewer (code review and live API checks).

> **How these prompts were written:** As in Assignment 2 and the midterm, I used Claude as a reviewer/supervisor. Claude drafted the wording of each prompt from the Assignment 3 handout; I read each one, made sure I understood what it would change, and sent it to Viber. Viber wrote all of the code.
>
>

---

## Requirements → where they are met

| Handout requirement | Implementation |
|---|---|
| PostgreSQL with Docker Compose | `docker-compose.yml`: `db` (postgres:16, named volume, healthcheck) + `app` (starts after db is healthy) |
| Prisma as the ORM | `prisma/schema.prisma`, `prisma.config.ts`, shared client in `lib/prisma.ts` |
| At least three related models with foreign keys | **Company** 1 → many **Role** 1 → many **Highlight** (`Role.companyId`, `Highlight.roleId`); deleting a Role deletes its Highlights; a Company with Roles can't be deleted |
| Migrations and seed data | `prisma/migrations/…_init/migration.sql`; `prisma/seed.ts` loads my real work history from `data/experience.json` (safe to run twice) |
| Interface → API → Prisma → PostgreSQL write and read path | `/admin/experience` → `POST/PUT/DELETE /api/experience` → `lib/experience.ts` (Prisma, one transaction per write) → PostgreSQL; `/experience` and About Me read through `GET /api/experience` |
| Display a stored result with related data | Each role is returned with its Company (`companyRecord`) and Highlights (`highlightRecords`); `GET /api/companies` lists each company with its roles |
| Reject invalid input without creating a record | Validation runs before any write; missing company/title or end date before start date → 400 with field errors, no rows created |
| Setup instructions | README: Run with Docker (prerequisites, configure, start, stop and reset), Database (models, relations, migrations, seed), Work history API |

---

## Prompt log

| # | Goal | Prompt (summary) | Resulting change | Commit |
|---|------|------------------|------------------|--------|
| 1 | Docker + PostgreSQL | Containerize the Next.js app (Node 20); `docker-compose.yml` with `db` (postgres:16, named volume, `pg_isready` healthcheck, env-based credentials) and `app` (port 3000, waits for healthy db, gets `DATABASE_URL`; Gemini variables optional); `.dockerignore`; `.env.example` placeholders; README "Run with Docker". No Prisma, no feature changes. | Dockerfile, compose file, `.dockerignore`, README section. Verified: `docker compose up --build` → db **Healthy**, site unchanged on `localhost:3000`. | `1def197` |
| — | Real data for the seed (my own edit) | Before seeding, I added real highlights to my roles in `/admin/experience` (running `npm run dev`, not Docker — see Critique 1) and removed roles I don't want to show. | 3 roles with 7 highlights in `data/experience.json`. | `23c8971` |
| 2 | Prisma, three related models, migration, seed | Add current stable Prisma; models Company (unique name, industry) → Role (title, location, start/end dates, `companyId`) → Highlight (text, position, `roleId`); declared relations, cascade delete for highlights, restrict for companies with roles; first migration committed; seed from `data/experience.json` reusing companies by name, no invented data, safe to rerun; `lib/prisma.ts`; container applies migrations, seeds, then starts; README "Database". No API/page changes. | Prisma 7 schema, `init` migration with both foreign keys, seed script, startup command `migrate deploy && db seed && start`. | `1e13461` |
| 3 | Switch Experience to the database | Replace JSON reads/writes in `lib/experience.ts` with Prisma: list/get include company and highlights; create/update in one transaction (connect-or-create Company, write Role, write Highlights in order); delete cascades; validation before any write (required fields, YYYY-MM dates, end ≥ start, non-empty highlights) → 400 and nothing written; same URLs and status codes; pages and assistant read from the database; remove the unused skills field; JSON kept only as seed source. | Experience runs entirely on PostgreSQL. | `712dea3` |
| 4 | Make relations visible + finish docs | Add nested `companyRecord` and `highlightRecords` to every `/api/experience` response (keep flat fields for the pages); add `GET /api/companies` (each company with its roles and highlight counts); complete README setup in order (prerequisites → configure → start → what happens on startup → models and relations → endpoints with examples → reset with `docker compose down -v`); lint. | Nested related records in responses; companies endpoint; reorganized README. | `7a68887` |

### Verification (live, `localhost:3000`, after step 3–4)

| Check | Result |
|---|---|
| `GET /api/experience` | 200 — 3 roles from PostgreSQL, each with its company and highlights |
| `POST` with empty company/title and end date before start | **400** with 3 field errors |
| Role count after invalid attempts | unchanged (3 → 3) — nothing written |
| `POST` valid role with a new company and 2 highlights | **201 Created**, returned with company and highlights |
| `GET /api/experience/<id>` | 200, with related company and highlights |
| `DELETE /api/experience/<id>` | 204; its highlights were removed with it |
| `GET /api/companies` | 200 — Apple, BMO, Coast Capital, each listing its role |

---

## Critique of the process and generated code

### Critique 1 — Editing data while Docker was running would not have reached my repo
- **Situation:** Before step 2, I needed real highlights in `data/experience.json`, because the seed copies that file and my roles had none (the Highlight table would have started empty).
- **Problem:** The Docker container runs from a *copy* of my files. Admin edits made while using the Docker site are saved inside the container, not to the file in my project folder, so Git and the seed would never see them.
- **My decision:** Stopped Docker (`docker compose down`), ran `npm run dev` so edits saved to the real file, then committed it before sending prompt 2.
- **Check:** After seeding, the database held 3 companies, 3 roles, and 7 highlights matching my file.

### Critique 2 — The API hide the relationships it was supposed to show
- **File / commit:** `lib/experience.ts` · `712dea3` → `7a68887`
- **Agent output:** After switching to Prisma, responses flattened the related records: the company came back as plain text (`"company": "BMO"`) and highlights as a list of strings.
- **My decision:** Kept the flat fields (the pages depend on them) but asked for the related records nested as `companyRecord` and `highlightRecords`, and added `GET /api/companies` to show the relation from the company side.
- **Reason:** The assignment asks to retrieve a saved record *with its related data*; a reader of the response should be able to see the linked records and their ids, not just copied text.
- **Check:** `GET /api/experience` now shows `companyRecord: { id, name, industry }` and three `highlightRecords` for BMO.

### Critique 3 — Deleting a role leaves its company behind (kept on purpose)
- **File / commit:** `prisma/schema.prisma` · `1e13461`
- **Observation:** A test role created and deleted during checking left an empty "ZZ Test Co" company in my local database.
- **My decision:** Kept the behavior. A company is shared by all its roles, so deleting one role shouldn't delete the company; and a company that still has roles can't be deleted (`ON DELETE RESTRICT`), which protects real data. Highlights, which belong to exactly one role, are deleted with it (`ON DELETE CASCADE`).
- **Cleanup:** The test company existed only in my local Docker volume, not in the repo; `docker compose down -v` resets the database and reseeds it.
