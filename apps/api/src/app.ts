import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import multer from 'multer'
import sharp from 'sharp'
import { pool } from './db'

function uploadsDir() {
  return path.resolve(process.cwd(), process.env.UPLOADS_DIR || 'uploads')
}

function artistPictureUrl(id: number, picturePath: string | null) {
  if (!picturePath) return null
  return `/api/artists/${id}/picture`
}

function albumCoverUrl(id: number, coverPath: string | null) {
  if (!coverPath) return null
  return `/api/albums/${id}/cover`
}

export function createApp() {
  const app = express()
  const upload = multer({ storage: multer.memoryStorage() })

  const rootUploads = uploadsDir()
  const artistUploads = path.join(rootUploads, 'artists')
  const albumUploads = path.join(rootUploads, 'albums')
  fs.mkdirSync(artistUploads, { recursive: true })
  fs.mkdirSync(albumUploads, { recursive: true })

  app.use(cors())
  app.use(express.json())

  const api = express.Router()

  api.get('/artists', async (_req, res) => {
    const q = await pool.query('SELECT id, name, picture_path as "picturePath" FROM artists ORDER BY name ASC')
    res.json(
      q.rows.map((row: Record<string, unknown>) => ({
        id: Number(row.id),
        name: String(row.name),
        pictureUrl: artistPictureUrl(Number(row.id), row.picturePath as string | null),
      })),
    )
  })

  api.post('/artists', async (req, res) => {
    const name = String(req.body?.name ?? '').trim()
    if (!name) return res.status(400).json({ error: 'name required' })
    const q = await pool.query('INSERT INTO artists (name) VALUES ($1) RETURNING id, name, picture_path as "picturePath"', [name])
    const row = q.rows[0]
    res.status(201).json({
      id: Number(row.id),
      name: String(row.name),
      pictureUrl: artistPictureUrl(Number(row.id), row.picturePath as string | null),
    })
  })

  api.patch('/artists/:id', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })
    const name = String(req.body?.name ?? '').trim()
    if (!name) return res.status(400).json({ error: 'name required' })
    const q = await pool.query('UPDATE artists SET name = $1 WHERE id = $2', [name, id])
    if (!q.rowCount) return res.status(404).json({ error: 'artist not found' })
    res.json({ ok: true })
  })

  api.post('/artists/:id/picture', upload.single('picture'), async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })
    if (!req.file) return res.status(400).json({ error: 'picture required' })

    const artistQ = await pool.query('SELECT id, picture_path as "picturePath" FROM artists WHERE id = $1', [id])
    if (!artistQ.rowCount) return res.status(404).json({ error: 'artist not found' })
    const currentPath = artistQ.rows[0].picturePath as string | null

    const fileName = `${id}-${Date.now()}.webp`
    const absPath = path.join(artistUploads, fileName)
    await sharp(req.file.buffer).rotate().resize(1200, 1200, { fit: 'inside' }).webp({ quality: 85 }).toFile(absPath)

    if (currentPath) {
      const oldPath = path.join(artistUploads, path.basename(currentPath))
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath)
    }

    await pool.query('UPDATE artists SET picture_path = $1 WHERE id = $2', [fileName, id])
    res.status(201).json({ pictureUrl: `/api/artists/${id}/picture` })
  })

  api.get('/artists/:id/picture', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })
    const q = await pool.query('SELECT picture_path as "picturePath" FROM artists WHERE id = $1', [id])
    if (!q.rowCount) return res.status(404).json({ error: 'artist not found' })
    const rel = q.rows[0].picturePath as string | null
    if (!rel) return res.status(404).json({ error: 'picture not found' })
    const absPath = path.join(artistUploads, path.basename(rel))
    if (!fs.existsSync(absPath)) return res.status(404).json({ error: 'picture not found' })
    res.setHeader('Content-Type', 'image/webp')
    res.sendFile(absPath)
  })

  api.get('/albums', async (_req, res) => {
    const q = await pool.query(`
      SELECT
        albums.id,
        albums.title,
        albums.cover_path as "coverPath",
        artists.id as "artistId",
        artists.name as "artistName"
      FROM albums
      JOIN artists ON artists.id = albums.artist_id
      ORDER BY artists.name ASC, albums.title ASC
    `)
    res.json(
      q.rows.map((row: Record<string, unknown>) => ({
        id: Number(row.id),
        title: String(row.title),
        artistId: Number(row.artistId),
        artistName: String(row.artistName),
        coverUrl: albumCoverUrl(Number(row.id), row.coverPath as string | null),
      })),
    )
  })

  api.get('/albums/:id', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })
    const q = await pool.query(
      `
      SELECT
        albums.id,
        albums.title,
        albums.cover_path as "coverPath",
        artists.id as "artistId",
        artists.name as "artistName"
      FROM albums
      JOIN artists ON artists.id = albums.artist_id
      WHERE albums.id = $1
      `,
      [id],
    )
    if (!q.rowCount) return res.status(404).json({ error: 'album not found' })
    const row = q.rows[0]
    res.json({
      id: Number(row.id),
      title: String(row.title),
      artistId: Number(row.artistId),
      artistName: String(row.artistName),
      coverUrl: albumCoverUrl(Number(row.id), row.coverPath as string | null),
    })
  })

  api.post('/albums', async (req, res) => {
    const artistId = Number(req.body?.artistId)
    const title = String(req.body?.title ?? '').trim()
    if (!Number.isFinite(artistId) || artistId <= 0) return res.status(400).json({ error: 'artistId required' })
    if (!title) return res.status(400).json({ error: 'title required' })

    const artist = await pool.query('SELECT id, name FROM artists WHERE id = $1', [artistId])
    if (!artist.rowCount) return res.status(404).json({ error: 'artist not found' })

    const q = await pool.query(
      'INSERT INTO albums (artist_id, title) VALUES ($1, $2) RETURNING id, title, cover_path as "coverPath"',
      [artistId, title],
    )
    const row = q.rows[0]
    res.status(201).json({
      id: Number(row.id),
      title: String(row.title),
      artistId,
      artistName: String(artist.rows[0].name),
      coverUrl: albumCoverUrl(Number(row.id), row.coverPath as string | null),
    })
  })

  api.patch('/albums/:id', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })

    const titleRaw = req.body?.title
    const artistIdRaw = req.body?.artistId
    const hasTitle = titleRaw !== undefined
    const hasArtistId = artistIdRaw !== undefined
    if (!hasTitle && !hasArtistId) return res.status(400).json({ error: 'no fields to update' })

    const album = await pool.query('SELECT id, artist_id as "artistId", title FROM albums WHERE id = $1', [id])
    if (!album.rowCount) return res.status(404).json({ error: 'album not found' })

    const title = hasTitle ? String(titleRaw ?? '').trim() : String(album.rows[0].title)
    if (!title) return res.status(400).json({ error: 'title required' })

    const artistId = hasArtistId ? Number(artistIdRaw) : Number(album.rows[0].artistId)
    if (!Number.isFinite(artistId) || artistId <= 0) return res.status(400).json({ error: 'artistId invalid' })
    const artist = await pool.query('SELECT id FROM artists WHERE id = $1', [artistId])
    if (!artist.rowCount) return res.status(404).json({ error: 'artist not found' })

    await pool.query('UPDATE albums SET title = $1, artist_id = $2 WHERE id = $3', [title, artistId, id])
    res.json({ ok: true })
  })

  api.delete('/albums/:id', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })
    const q = await pool.query('SELECT cover_path as "coverPath" FROM albums WHERE id = $1', [id])
    if (!q.rowCount) return res.status(404).json({ error: 'album not found' })
    const coverPath = q.rows[0].coverPath as string | null
    await pool.query('DELETE FROM albums WHERE id = $1', [id])
    if (coverPath) {
      const abs = path.join(albumUploads, path.basename(coverPath))
      if (fs.existsSync(abs)) fs.unlinkSync(abs)
    }
    res.json({ ok: true })
  })

  api.post('/albums/:id/cover', upload.single('cover'), async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })
    if (!req.file) return res.status(400).json({ error: 'cover required' })

    const albumQ = await pool.query('SELECT id, cover_path as "coverPath" FROM albums WHERE id = $1', [id])
    if (!albumQ.rowCount) return res.status(404).json({ error: 'album not found' })
    const currentPath = albumQ.rows[0].coverPath as string | null

    const fileName = `${id}-${Date.now()}.webp`
    const absPath = path.join(albumUploads, fileName)
    await sharp(req.file.buffer).rotate().resize(1200, 1200, { fit: 'inside' }).webp({ quality: 85 }).toFile(absPath)

    if (currentPath) {
      const oldPath = path.join(albumUploads, path.basename(currentPath))
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath)
    }

    await pool.query('UPDATE albums SET cover_path = $1 WHERE id = $2', [fileName, id])
    res.status(201).json({ coverUrl: `/api/albums/${id}/cover` })
  })

  api.get('/albums/:id/cover', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })
    const q = await pool.query('SELECT cover_path as "coverPath" FROM albums WHERE id = $1', [id])
    if (!q.rowCount) return res.status(404).json({ error: 'album not found' })
    const rel = q.rows[0].coverPath as string | null
    if (!rel) return res.status(404).json({ error: 'cover not found' })
    const absPath = path.join(albumUploads, path.basename(rel))
    if (!fs.existsSync(absPath)) return res.status(404).json({ error: 'cover not found' })
    res.setHeader('Content-Type', 'image/webp')
    res.sendFile(absPath)
  })

  api.get('/songs', async (req, res) => {
    const albumId = req.query.albumId ? Number(req.query.albumId) : null
    if (req.query.albumId !== undefined && (!Number.isFinite(albumId) || (albumId ?? 0) <= 0)) {
      return res.status(400).json({ error: 'albumId invalid' })
    }
    if (albumId) {
      const q = await pool.query(
        `
        SELECT id, album_id as "albumId", title, track_number as "trackNumber", lyrics, duration_sec as "durationSec"
        FROM songs
        WHERE album_id = $1
        ORDER BY track_number ASC, id ASC
        `,
        [albumId],
      )
      return res.json(
        q.rows.map((row: Record<string, unknown>) => ({
          id: Number(row.id),
          albumId: Number(row.albumId),
          title: String(row.title),
          trackNumber: Number(row.trackNumber),
          lyrics: row.lyrics as string | null,
          durationSec: row.durationSec == null ? null : Number(row.durationSec),
        })),
      )
    }

    const q = await pool.query(
      `
      SELECT id, album_id as "albumId", title, track_number as "trackNumber", lyrics, duration_sec as "durationSec"
      FROM songs
      ORDER BY album_id ASC, track_number ASC, id ASC
      `,
    )
    res.json(
      q.rows.map((row: Record<string, unknown>) => ({
        id: Number(row.id),
        albumId: Number(row.albumId),
        title: String(row.title),
        trackNumber: Number(row.trackNumber),
        lyrics: row.lyrics as string | null,
        durationSec: row.durationSec == null ? null : Number(row.durationSec),
      })),
    )
  })

  api.post('/songs', async (req, res) => {
    const albumId = Number(req.body?.albumId)
    const title = String(req.body?.title ?? '').trim()
    const trackNumber = req.body?.trackNumber === undefined ? 1 : Number(req.body.trackNumber)
    const lyrics = req.body?.lyrics == null ? null : String(req.body.lyrics)
    const durationSec = req.body?.durationSec == null ? null : Number(req.body.durationSec)

    if (!Number.isFinite(albumId) || albumId <= 0) return res.status(400).json({ error: 'albumId required' })
    if (!title) return res.status(400).json({ error: 'title required' })
    if (!Number.isFinite(trackNumber) || trackNumber < 1) return res.status(400).json({ error: 'trackNumber invalid' })
    if (durationSec != null && (!Number.isFinite(durationSec) || durationSec < 0)) {
      return res.status(400).json({ error: 'durationSec invalid' })
    }

    const album = await pool.query('SELECT id FROM albums WHERE id = $1', [albumId])
    if (!album.rowCount) return res.status(404).json({ error: 'album not found' })

    const q = await pool.query(
      `
      INSERT INTO songs (album_id, title, track_number, lyrics, duration_sec)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, album_id as "albumId", title, track_number as "trackNumber", lyrics, duration_sec as "durationSec"
      `,
      [albumId, title, Math.floor(trackNumber), lyrics, durationSec],
    )

    const row = q.rows[0]
    res.status(201).json({
      id: Number(row.id),
      albumId: Number(row.albumId),
      title: String(row.title),
      trackNumber: Number(row.trackNumber),
      lyrics: row.lyrics as string | null,
      durationSec: row.durationSec == null ? null : Number(row.durationSec),
    })
  })

  api.patch('/songs/:id', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'invalid id' })

    const currentQ = await pool.query(
      'SELECT id, title, track_number as "trackNumber", lyrics, duration_sec as "durationSec" FROM songs WHERE id = $1',
      [id],
    )
    if (!currentQ.rowCount) return res.status(404).json({ error: 'song not found' })
    const current = currentQ.rows[0]

    const title = req.body?.title === undefined ? String(current.title) : String(req.body.title ?? '').trim()
    if (!title) return res.status(400).json({ error: 'title required' })

    const trackNumber = req.body?.trackNumber === undefined ? Number(current.trackNumber) : Number(req.body.trackNumber)
    if (!Number.isFinite(trackNumber) || trackNumber < 1) return res.status(400).json({ error: 'trackNumber invalid' })

    const lyrics = req.body?.lyrics === undefined ? (current.lyrics as string | null) : req.body.lyrics == null ? null : String(req.body.lyrics)
    const durationSec =
      req.body?.durationSec === undefined ? (current.durationSec as number | null) : req.body.durationSec == null ? null : Number(req.body.durationSec)
    if (durationSec != null && (!Number.isFinite(durationSec) || durationSec < 0)) {
      return res.status(400).json({ error: 'durationSec invalid' })
    }

    await pool.query('UPDATE songs SET title = $1, track_number = $2, lyrics = $3, duration_sec = $4 WHERE id = $5', [
      title,
      Math.floor(trackNumber),
      lyrics,
      durationSec,
      id,
    ])
    res.json({ ok: true })
  })

  app.use('/api', api)

  app.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  return app
}
