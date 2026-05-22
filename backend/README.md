# ERP — API NestJS

API Nest — dev **5002**, UI dev **3003** ; prod Docker mappe hôte **5002→5001** (API) et **3003→80** (UI). PostgreSQL (Supabase) via Prisma.

## Sécurité

1. **`x-api-key`** : obligatoire sur **toutes** les routes ; valeur = variable `API_KEY`.
2. **JWT** : après `POST /auth/login`, envoyer `Authorization: Bearer <token>` pour les routes protégées.
3. Ne commitez pas `.env`. Les identifiants partagés dans un chat doivent être **regénérés** (mot de passe DB, `API_KEY`, `JWT_SECRET`).

## Configuration

```bash
cp .env.example .env
# Renseigner DATABASE_URL, DIRECT_URL, API_KEY, JWT_SECRET
```

Exemple de variables (noms uniquement) :

- `DATABASE_URL` — Même host, port **6543** (souvent le seul ouvert), avec **`?pgbouncer=true`**.
- `DIRECT_URL` — **Même** host et **même** port **6543** que `DATABASE_URL`, **sans** `pgbouncer` (migrations Prisma) — utile si le port **5432** est bloqué sur le réseau.
- `API_KEY` — clé API serveur.
- `JWT_SECRET` — secret de signature JWT (chaîne longue aléatoire).

Le **compte super admin** n’est pas défini dans `.env` : il est **enregistré uniquement en base** (table `User`, champ `isSuperAdmin`). Pour créer le **premier** super admin après les migrations :

```bash
npm run create-super-admin -- admin@example.com 'votreMotDePasse'
```

(Si un super admin existe déjà, la commande échoue.)

## Commandes

### Première fois — appliquer le schéma sur Supabase

Depuis le dossier `backend`, avec un `.env` valide (`DATABASE_URL`, `DIRECT_URL`) :

```bash
npm install
npx prisma generate
npm run migrate:deploy
```

`migrate:deploy` exécute les SQL du dossier `prisma/migrations` (notamment `init`) sur la base.  
En local, si tu préfères générer toi-même les prochaines migrations : `npx prisma migrate dev --name <nom>`.

Puis données initiales et super admin :

```bash
npm run db:seed
npm run create-super-admin -- vous@domaine.com 'MotDePasseSûr'
npm run start:dev
```

**Si la connexion échoue (`P1001 Can't reach database server`)** :

1. **Tester avant Prisma** (depuis `backend/`, après `npm install`) :

   ```bash
   npm run db:ping
   ```

   Si `db:ping` échoue aussi, le problème est réseau / URL / SSL, pas Prisma seul.

2. **SSL** — Les deux URLs doivent inclure **`sslmode=require`** (ex. `...?sslmode=require` ou `...&sslmode=require`).

3. **Projet Supabase actif** — Dashboard → projet **non en pause** (réactiver si besoin).

4. **IPv6 / host `db.xxx.supabase.co`** — La connexion « **Direct** » pointe souvent vers une IP **IPv6**. Sur certains réseaux (box, VPN, entreprise), ça donne **P1001** alors que tout semble correct.

   **Contournement (port 5432 bloqué)** : `DATABASE_URL` et `DIRECT_URL` en **:6543** sur `db.[ref].supabase.co` — seul `DATABASE_URL` a **`?pgbouncer=true`**, `DIRECT_URL` n’a pas ce paramètre. Ajoute **`&sslmode=require`** / **`?sslmode=require`** si besoin.

5. **Mot de passe** — Réinitialise le mot de passe DB dans Supabase si besoin et regénère les chaînes.

6. **DNS / pare-feu** — Vérifie qu’aucun pare-feu ne bloque la sortie vers le host du pooler ou `db.*.supabase.co`.

Pour les migrations, Prisma utilise **`DIRECT_URL`** (`directUrl` dans `schema.prisma`).


## Endpoints principaux

| Méthode | Route | Headers | Description |
|--------|-------|---------|-------------|
| POST | `/auth/login` | `x-api-key`, body `{ email, password }` | JWT |
| GET | `/auth/me` | `x-api-key`, `Authorization: Bearer …` | Profil |
| GET | `/roles` | idem | Liste des rôles « modules » |
| GET | `/users` | idem | Liste utilisateurs — **super admin** |
| POST | `/users/admins` | idem | Créer un admin — **super admin** |
| PATCH | `/users/:id/roles` | idem, body `{ roleIds: string[] }` | Rôles d’un admin — **super admin** |
| GET | `/companies` | idem | Sociétés dont le super admin connecté est **propriétaire** |
| GET | `/companies/:id` | idem | Détail — même périmètre |
| POST | `/companies` | idem, body `{ name, description?, logo?, phone? }` | Créer une société |
| PATCH | `/companies/:id` | idem | Mettre à jour |
| DELETE | `/companies/:id` | idem | Supprimer |

Les **admins** (`isSuperAdmin: false`) reçoivent des **rôles** liés aux futurs modules ERP. Le super admin ne peut pas recevoir de rôles modifiés via l’API (flag `isSuperAdmin`). Un super admin peut posséder **plusieurs sociétés** (`Company`).
