import fs from 'node:fs/promises'
import path from 'node:path'
import { parseFile } from 'music-metadata'
import { initDb, pool } from '../db'

const AUDIO_EXTENSIONS = new Set(['.mp3', '.m4a', '.flac', '.wav', '.ogg', '.aac', '.aiff', '.alac', '.opus'])

async function walkAudioFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await walkAudioFiles(full)))
      continue
    }
    const ext = path.extname(entry.name).toLowerCase()
    if (AUDIO_EXTENSIONS.has(ext)) files.push(full)
  }

  return files
}

function pickArtist(common: { albumartist?: string; artist?: string; artists?: string[] }): string {
  const first = common.albumartist?.trim() || common.artist?.trim() || common.artists?.[0]?.trim() || ''
  return first || 'Unknown Artist'
}

function pickAlbum(common: { album?: string }): string {
  return common.album?.trim() || 'Unknown Album'
}

function pickTitle(common: { title?: string }, filePath: string): string {
  return common.title?.trim() || path.parse(filePath).name
}

function pickTrack(common: { track?: { no?: number | null } }): number | null {
  const no = common.track?.no
  if (typeof no !== 'number' || !Number.isFinite(no) || no < 1) return null
  return Math.floor(no)
}

function pickLyrics(common: { lyrics?: unknown }): string | null {
  const raw = common.lyrics
  if (Array.isArray(raw)) {
    const values = raw
      .map((v) => {
        if (typeof v === 'string') return v
        if (v && typeof v === 'object' && 'text' in v) return String((v as { text?: unknown }).text ?? '')
        return ''
      })
      .filter((v) => v.trim().length > 0)
    const joined = values.join('\n').trim()
    return joined || null
  }
  if (typeof raw === 'string') {
    const value = raw.trim()
    return value || null
  }
  return null
}

async function ensureArtist(name: string): Promise<number> {
  const existing = await pool.query('SELECT id FROM artists WHERE LOWER(name) = LOWER($1) LIMIT 1', [name])
  if (existing.rowCount) return Number(existing.rows[0].id)
  const inserted = await pool.query('INSERT INTO artists (name) VALUES ($1) RETURNING id', [name])
  return Number(inserted.rows[0].id)
}

async function ensureAlbum(artistId: number, title: string): Promise<number> {
  const existing = await pool.query('SELECT id FROM albums WHERE artist_id = $1 AND LOWER(title) = LOWER($2) LIMIT 1', [artistId, title])
  if (existing.rowCount) return Number(existing.rows[0].id)
  const inserted = await pool.query('INSERT INTO albums (artist_id, title) VALUES ($1, $2) RETURNING id', [artistId, title])
  return Number(inserted.rows[0].id)
}

async function nextTrackNumber(albumId: number): Promise<number> {
  const q = await pool.query('SELECT COALESCE(MAX(track_number), 0) as max FROM songs WHERE album_id = $1', [albumId])
  return Number(q.rows[0].max) + 1
}

async function songExists(albumId: number, title: string, trackNumber: number): Promise<boolean> {
  const q = await pool.query(
    'SELECT id FROM songs WHERE album_id = $1 AND LOWER(title) = LOWER($2) AND track_number = $3 LIMIT 1',
    [albumId, title, trackNumber],
  )
  return Number(q.rowCount ?? 0) > 0
}

async function run() {
  const musicDirArg = process.argv[2]?.trim()
  const musicDir =
    musicDirArg || process.env.MUSIC_DIR?.trim() || path.resolve(process.cwd(), '..', '..', 'music')

  await initDb()

  const stat = await fs.stat(musicDir).catch(() => null)
  if (!stat || !stat.isDirectory()) {
    throw new Error(`music directory not found: ${musicDir}`)
  }

  const files = await walkAudioFiles(musicDir)
  let insertedArtists = 0
  let insertedAlbums = 0
  let insertedSongs = 0
  let skippedSongs = 0

  for (const filePath of files) {
    try {
      const meta = await parseFile(filePath)
      const artist = pickArtist(meta.common)
      const album = pickAlbum(meta.common)
      const title = pickTitle(meta.common, filePath)
      const lyrics = pickLyrics(meta.common)
      const durationSec = typeof meta.format.duration === 'number' && Number.isFinite(meta.format.duration) ? meta.format.duration : null

      const existingArtist = await pool.query('SELECT id FROM artists WHERE LOWER(name) = LOWER($1) LIMIT 1', [artist])
      const artistId = existingArtist.rowCount ? Number(existingArtist.rows[0].id) : await ensureArtist(artist)
      if (!existingArtist.rowCount) insertedArtists += 1

      const existingAlbum = await pool.query('SELECT id FROM albums WHERE artist_id = $1 AND LOWER(title) = LOWER($2) LIMIT 1', [artistId, album])
      const albumId = existingAlbum.rowCount ? Number(existingAlbum.rows[0].id) : await ensureAlbum(artistId, album)
      if (!existingAlbum.rowCount) insertedAlbums += 1

      const trackNumber = pickTrack(meta.common) ?? (await nextTrackNumber(albumId))
      const exists = await songExists(albumId, title, trackNumber)
      if (exists) {
        skippedSongs += 1
        continue
      }

      await pool.query(
        'INSERT INTO songs (album_id, title, track_number, lyrics, duration_sec) VALUES ($1, $2, $3, $4, $5)',
        [albumId, title, trackNumber, lyrics, durationSec],
      )
      insertedSongs += 1
    } catch {
      skippedSongs += 1
    }
  }

  console.log(`Scanned files: ${files.length}`)
  console.log(`Inserted artists: ${insertedArtists}`)
  console.log(`Inserted albums: ${insertedAlbums}`)
  console.log(`Inserted songs: ${insertedSongs}`)
  console.log(`Skipped files/songs: ${skippedSongs}`)

  await pool.end()
}

run().catch(async (err) => {
  console.error(err)
  await pool.end()
  process.exit(1)
})
