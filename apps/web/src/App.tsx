import { FormEvent, useEffect, useState } from 'react'

type Artist = { id: number; name: string; pictureUrl: string | null }
type Album = { id: number; title: string; artistId: number; artistName: string; coverUrl: string | null }
type Song = { id: number; albumId: number; title: string; trackNumber: number; lyrics: string | null; durationSec: number | null }

export default function App() {
  const [artists, setArtists] = useState<Artist[]>([])
  const [albums, setAlbums] = useState<Album[]>([])
  const [songs, setSongs] = useState<Song[]>([])
  const [artistName, setArtistName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [openModal, setOpenModal] = useState<'artist' | null>(null)
  const [selectedArtistId, setSelectedArtistId] = useState<number | null>(null)
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null)

  async function loadAll() {
    const [artistsRes, albumsRes] = await Promise.all([fetch('/api/artists'), fetch('/api/albums')])
    if (!artistsRes.ok || !albumsRes.ok) throw new Error('failed to load metadata')
    const [artistsJson, albumsJson] = await Promise.all([artistsRes.json(), albumsRes.json()])
    setArtists(artistsJson)
    setAlbums(albumsJson)

    if (!selectedArtistId && artistsJson.length > 0) {
      setSelectedArtistId(artistsJson[0].id)
    }
  }

  useEffect(() => {
    loadAll().catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  async function onCreateArtist(e: FormEvent) {
    e.preventDefault()
    const name = artistName.trim()
    if (!name) return
    const res = await fetch('/api/artists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    if (!res.ok) throw new Error('failed to create artist')
    setArtistName('')
    setOpenModal(null)
    await loadAll()
  }

  function onSelectArtist(artistId: number) {
    setSelectedArtistId(artistId)
    setSelectedAlbumId(null)
    setSongs([])
  }

  async function onSelectAlbum(albumId: number) {
    setSelectedAlbumId(albumId)
    const songsRes = await fetch(`/api/songs?albumId=${albumId}`)
    if (!songsRes.ok) {
      setError('failed to load songs')
      return
    }
    const songsJson = await songsRes.json()
    setSongs(songsJson)
  }

  const artistAlbums = selectedArtistId ? albums.filter((album) => album.artistId === selectedArtistId) : []
  const visibleArtists = selectedArtistId ? artists.filter((artist) => artist.id === selectedArtistId) : artists
  const visibleAlbums = selectedAlbumId ? artistAlbums.filter((album) => album.id === selectedAlbumId) : artistAlbums

  return (
    <div className="page">
      <header className="hero">
        <h1>sound information</h1>
        <div className="heroActions">
          <button type="button" className="iconButton" title="New artist" aria-label="New artist" onClick={() => setOpenModal('artist')}>
            🎤
          </button>
        </div>
      </header>

      {error ? <div className="error">{error}</div> : null}

      <section className="grid">
        <article className="card">
          <ul>
            {visibleArtists.map((artist) => (
              <li key={artist.id}>
                <button
                  type="button"
                  className={artist.id === selectedArtistId ? 'listButton active' : 'listButton'}
                  onClick={() => {
                    if (artist.id === selectedArtistId) {
                      setSelectedArtistId(null)
                      setSelectedAlbumId(null)
                      setSongs([])
                      return
                    }
                    onSelectArtist(artist.id)
                  }}
                >
                  {artist.name}
                </button>
              </li>
            ))}
          </ul>
        </article>

        <article className="card">
          <ul>
            {visibleAlbums.map((album) => (
              <li key={album.id}>
                <button
                  type="button"
                  className={album.id === selectedAlbumId ? 'listButton active' : 'listButton'}
                  onClick={() => {
                    if (album.id === selectedAlbumId) {
                      setSelectedAlbumId(null)
                      setSongs([])
                      return
                    }
                    onSelectAlbum(album.id).catch((err) => setError(err instanceof Error ? err.message : String(err)))
                  }}
                >
                  {album.title}
                </button>
              </li>
            ))}
          </ul>
        </article>

        <article className="card">
          <ul>
            {songs.map((song) => (
              <li key={song.id}>
                {song.trackNumber}. {song.title}
              </li>
            ))}
          </ul>
        </article>
      </section>

      {openModal === 'artist' ? (
        <div className="modalOverlay" role="presentation">
          <div className="modal">
            <h3>New artist</h3>
            <button type="button" className="closeButton" onClick={() => setOpenModal(null)} aria-label="Close">
              ✕
            </button>
            <form
              onSubmit={(e) => {
                onCreateArtist(e).catch((err) => setError(err instanceof Error ? err.message : String(err)))
              }}
            >
              <input value={artistName} onChange={(e) => setArtistName(e.target.value)} placeholder="Artist name" />
              <button type="submit">Create artist</button>
            </form>
          </div>
        </div>
      ) : null}

    </div>
  )
}
