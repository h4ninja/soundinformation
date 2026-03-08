# sound-information

General-purpose music metadata service.

It stores artist info, album info, song metadata, lyrics, album covers, and artist pictures.

It does not store audio files.

## Stack

- PostgreSQL
- Express API
- Vite + React frontend

## Quick start

1. Start PostgreSQL:

```bash
docker compose up -d
```

2. Install dependencies:

```bash
npm install
```

3. Run API and web:

```bash
npm run dev
```

## Import local music metadata

Copy your audio folder to `sound-information/music` and run:

```bash
npm run import:music -w apps/api
```

Optional custom directory:

```bash
npm run import:music -w apps/api -- /absolute/path/to/music
```

## Environment

API defaults:

- `PORT=3839`
- `DATABASE_URL=postgres://sound:sound@localhost:5432/sound_information`
- `UPLOADS_DIR=apps/api/uploads`

Web dev server runs on `http://localhost:3838` and proxies `/api` to `http://localhost:3839`.

## Endpoints

- `GET /api/artists`
- `POST /api/artists`
- `PATCH /api/artists/:id`
- `POST /api/artists/:id/picture`
- `GET /api/artists/:id/picture`
- `GET /api/albums`
- `GET /api/albums/:id`
- `POST /api/albums`
- `PATCH /api/albums/:id`
- `DELETE /api/albums/:id`
- `POST /api/albums/:id/cover`
- `GET /api/albums/:id/cover`
- `GET /api/songs`
- `POST /api/songs`
- `PATCH /api/songs/:id`
- `GET /health`
