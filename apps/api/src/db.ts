import { Pool } from 'pg'

const connectionString = process.env.DATABASE_URL || 'postgres://sound:sound@localhost:5432/sound_information'

export const pool = new Pool({ connectionString })

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS artists (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      picture_path TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS albums (
      id BIGSERIAL PRIMARY KEY,
      artist_id BIGINT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      cover_path TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS songs (
      id BIGSERIAL PRIMARY KEY,
      album_id BIGINT NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      track_number INTEGER NOT NULL DEFAULT 1,
      lyrics TEXT,
      duration_sec DOUBLE PRECISION,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_albums_artist_id ON albums(artist_id);
    CREATE INDEX IF NOT EXISTS idx_songs_album_id ON songs(album_id);
  `)
}
