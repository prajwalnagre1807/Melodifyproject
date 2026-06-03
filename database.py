"""
database.py - Database module for Music Player Application
Handles all SQLite database operations including:
- Database initialization and table creation
- User management (signup, login)
- Song management (CRUD operations)
- Favorites management
- Playlist management
- Recently played tracking
"""

import sqlite3
import os
from datetime import datetime

# Database file path
DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'music_app.db')


def get_db_connection():
    """Create and return a database connection with row factory enabled."""
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row  # Access columns by name
    conn.execute("PRAGMA foreign_keys = ON")  # Enable foreign key support
    return conn


def init_db():
    """Initialize the database with all required tables."""
    conn = get_db_connection()
    cursor = conn.cursor()

    # Users table - stores user account information
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    # Songs table - stores the music library
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS songs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            album TEXT DEFAULT 'Unknown Album',
            duration TEXT DEFAULT '0:00',
            file_path TEXT NOT NULL,
            cover_image TEXT DEFAULT 'default_cover.jpg',
            genre TEXT DEFAULT 'Unknown',
            added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    # Favorites table - links users to their favorite songs
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS favorites (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            song_id INTEGER NOT NULL,
            added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE,
            UNIQUE(user_id, song_id)
        )
    ''')

    # Playlists table - stores user-created playlists
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS playlists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            cover_image TEXT DEFAULT 'playlist_default.jpg',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    ''')

    # Playlist songs table - links songs to playlists (many-to-many)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS playlist_songs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            playlist_id INTEGER NOT NULL,
            song_id INTEGER NOT NULL,
            added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
            FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE,
            UNIQUE(playlist_id, song_id)
        )
    ''')

    # Recently played table - tracks user listening history
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS recently_played (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            song_id INTEGER NOT NULL,
            played_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE
        )
    ''')

    conn.commit()
    conn.close()
    print("[DB] Database initialized successfully.")


# ==================== USER OPERATIONS ====================

def create_user(username, email, password):
    """Register a new user. Returns True on success, error message on failure."""
    conn = get_db_connection()
    try:
        conn.execute(
            'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
            (username, email, password)
        )
        conn.commit()
        return True
    except sqlite3.IntegrityError as e:
        if 'username' in str(e):
            return 'Username already exists'
        elif 'email' in str(e):
            return 'Email already registered'
        return 'Registration failed'
    finally:
        conn.close()


def authenticate_user(username, password):
    """Authenticate a user with username and password. Returns user dict or None."""
    conn = get_db_connection()
    user = conn.execute(
        'SELECT * FROM users WHERE username = ? AND password = ?',
        (username, password)
    ).fetchone()
    conn.close()
    return dict(user) if user else None


# ==================== SONG OPERATIONS ====================

def get_all_songs():
    """Retrieve all songs from the library."""
    conn = get_db_connection()
    songs = conn.execute('SELECT * FROM songs ORDER BY title ASC').fetchall()
    conn.close()
    return [dict(s) for s in songs]


def get_song_by_id(song_id):
    """Retrieve a single song by its ID."""
    conn = get_db_connection()
    song = conn.execute('SELECT * FROM songs WHERE id = ?', (song_id,)).fetchone()
    conn.close()
    return dict(song) if song else None


def search_songs(query):
    """Search songs by title or artist name."""
    conn = get_db_connection()
    search_term = f'%{query}%'
    songs = conn.execute(
        '''SELECT * FROM songs 
           WHERE title LIKE ? OR artist LIKE ? 
           ORDER BY title ASC''',
        (search_term, search_term)
    ).fetchall()
    conn.close()
    return [dict(s) for s in songs]


def add_song(title, artist, album, duration, file_path, cover_image='default_cover.jpg', genre='Unknown'):
    """Add a new song to the library."""
    conn = get_db_connection()
    try:
        conn.execute(
            '''INSERT INTO songs (title, artist, album, duration, file_path, cover_image, genre) 
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            (title, artist, album, duration, file_path, cover_image, genre)
        )
        conn.commit()
        return True
    except Exception as e:
        print(f"[DB] Error adding song: {e}")
        return False
    finally:
        conn.close()


# ==================== FAVORITES OPERATIONS ====================

def add_to_favorites(user_id, song_id):
    """Add a song to a user's favorites."""
    conn = get_db_connection()
    try:
        conn.execute(
            'INSERT INTO favorites (user_id, song_id) VALUES (?, ?)',
            (user_id, song_id)
        )
        conn.commit()
        return True
    except sqlite3.IntegrityError:
        return False  # Already in favorites
    finally:
        conn.close()


def remove_from_favorites(user_id, song_id):
    """Remove a song from a user's favorites."""
    conn = get_db_connection()
    conn.execute(
        'DELETE FROM favorites WHERE user_id = ? AND song_id = ?',
        (user_id, song_id)
    )
    conn.commit()
    conn.close()
    return True


def get_favorites(user_id):
    """Get all favorite songs for a user."""
    conn = get_db_connection()
    songs = conn.execute(
        '''SELECT s.*, f.added_at as favorited_at 
           FROM songs s 
           JOIN favorites f ON s.id = f.song_id 
           WHERE f.user_id = ? 
           ORDER BY f.added_at DESC''',
        (user_id,)
    ).fetchall()
    conn.close()
    return [dict(s) for s in songs]


def is_favorite(user_id, song_id):
    """Check if a song is in user's favorites."""
    conn = get_db_connection()
    fav = conn.execute(
        'SELECT id FROM favorites WHERE user_id = ? AND song_id = ?',
        (user_id, song_id)
    ).fetchone()
    conn.close()
    return fav is not None


# ==================== PLAYLIST OPERATIONS ====================

def create_playlist(user_id, name, description=''):
    """Create a new playlist for a user."""
    conn = get_db_connection()
    try:
        cursor = conn.execute(
            'INSERT INTO playlists (user_id, name, description) VALUES (?, ?, ?)',
            (user_id, name, description)
        )
        conn.commit()
        playlist_id = cursor.lastrowid
        return playlist_id
    except Exception as e:
        print(f"[DB] Error creating playlist: {e}")
        return None
    finally:
        conn.close()


def get_user_playlists(user_id):
    """Get all playlists for a user, including song count."""
    conn = get_db_connection()
    playlists = conn.execute(
        '''SELECT p.*, COUNT(ps.id) as song_count
           FROM playlists p 
           LEFT JOIN playlist_songs ps ON p.id = ps.playlist_id
           WHERE p.user_id = ? 
           GROUP BY p.id
           ORDER BY p.created_at DESC''',
        (user_id,)
    ).fetchall()
    conn.close()
    return [dict(p) for p in playlists]


def get_playlist_songs(playlist_id):
    """Get all songs in a playlist."""
    conn = get_db_connection()
    songs = conn.execute(
        '''SELECT s.*, ps.added_at as added_to_playlist
           FROM songs s 
           JOIN playlist_songs ps ON s.id = ps.song_id 
           WHERE ps.playlist_id = ? 
           ORDER BY ps.added_at ASC''',
        (playlist_id,)
    ).fetchall()
    conn.close()
    return [dict(s) for s in songs]


def add_song_to_playlist(playlist_id, song_id):
    """Add a song to a playlist."""
    conn = get_db_connection()
    try:
        conn.execute(
            'INSERT INTO playlist_songs (playlist_id, song_id) VALUES (?, ?)',
            (playlist_id, song_id)
        )
        conn.commit()
        return True
    except sqlite3.IntegrityError:
        return False  # Song already in playlist
    finally:
        conn.close()


def remove_song_from_playlist(playlist_id, song_id):
    """Remove a song from a playlist."""
    conn = get_db_connection()
    conn.execute(
        'DELETE FROM playlist_songs WHERE playlist_id = ? AND song_id = ?',
        (playlist_id, song_id)
    )
    conn.commit()
    conn.close()
    return True


def delete_playlist(playlist_id, user_id):
    """Delete a playlist (only if owned by the user)."""
    conn = get_db_connection()
    conn.execute(
        'DELETE FROM playlists WHERE id = ? AND user_id = ?',
        (playlist_id, user_id)
    )
    conn.commit()
    conn.close()
    return True


def get_playlist_by_id(playlist_id):
    """Retrieve a single playlist by ID."""
    conn = get_db_connection()
    playlist = conn.execute(
        'SELECT * FROM playlists WHERE id = ?', (playlist_id,)
    ).fetchone()
    conn.close()
    return dict(playlist) if playlist else None


# ==================== RECENTLY PLAYED OPERATIONS ====================

def add_to_recently_played(user_id, song_id):
    """Record a song as recently played by the user."""
    conn = get_db_connection()
    try:
        conn.execute(
            'INSERT INTO recently_played (user_id, song_id) VALUES (?, ?)',
            (user_id, song_id)
        )
        conn.commit()
    except Exception as e:
        print(f"[DB] Error recording recently played: {e}")
    finally:
        conn.close()


def get_recently_played(user_id, limit=20):
    """Get recently played songs for a user (most recent first, no duplicates)."""
    conn = get_db_connection()
    songs = conn.execute(
        '''SELECT s.*, MAX(rp.played_at) as last_played
           FROM songs s 
           JOIN recently_played rp ON s.id = rp.song_id 
           WHERE rp.user_id = ? 
           GROUP BY s.id
           ORDER BY last_played DESC 
           LIMIT ?''',
        (user_id, limit)
    ).fetchall()
    conn.close()
    return [dict(s) for s in songs]


# ==================== SEED DATA ====================

def seed_sample_songs():
    """Insert sample songs into the database for demonstration."""
    conn = get_db_connection()
    existing = conn.execute('SELECT COUNT(*) FROM songs').fetchone()[0]
    if existing > 0:
        conn.close()
        print("[DB] Songs already exist, skipping seed.")
        return

    # Sample songs - these map to files you place in static/songs/
    sample_songs = [
        ('Blinding Lights', 'The Weeknd', 'After Hours', '3:20', 'blinding_lights.mp3', 'cover1.jpg', 'Pop'),
        ('Bohemian Rhapsody', 'Queen', 'A Night at the Opera', '5:55', 'bohemian_rhapsody.mp3', 'cover2.jpg', 'Rock'),
        ('Shape of You', 'Ed Sheeran', 'Divide', '3:53', 'shape_of_you.mp3', 'cover3.jpg', 'Pop'),
        ('Stairway to Heaven', 'Led Zeppelin', 'Led Zeppelin IV', '8:02', 'stairway_to_heaven.mp3', 'cover4.jpg', 'Rock'),
        ('Billie Jean', 'Michael Jackson', 'Thriller', '4:54', 'billie_jean.mp3', 'cover5.jpg', 'Pop'),
        ('Hotel California', 'Eagles', 'Hotel California', '6:30', 'hotel_california.mp3', 'cover6.jpg', 'Rock'),
        ('Lose Yourself', 'Eminem', '8 Mile Soundtrack', '5:26', 'lose_yourself.mp3', 'cover7.jpg', 'Hip Hop'),
        ('Rolling in the Deep', 'Adele', '21', '3:48', 'rolling_in_the_deep.mp3', 'cover8.jpg', 'Pop'),
        ('Smells Like Teen Spirit', 'Nirvana', 'Nevermind', '5:01', 'smells_like_teen_spirit.mp3', 'cover9.jpg', 'Grunge'),
        ('Imagine', 'John Lennon', 'Imagine', '3:07', 'imagine.mp3', 'cover10.jpg', 'Pop'),
        ('Starboy', 'The Weeknd', 'Starboy', '3:50', 'starboy.mp3', 'cover11.jpg', 'Pop'),
        ('Uptown Funk', 'Bruno Mars', 'Uptown Special', '4:30', 'uptown_funk.mp3', 'cover12.jpg', 'Funk'),
        ('Someone Like You', 'Adele', '21', '4:45', 'someone_like_you.mp3', 'cover13.jpg', 'Pop'),
        ('Wonderwall', 'Oasis', 'Morning Glory', '4:18', 'wonderwall.mp3', 'cover14.jpg', 'Rock'),
        ('Despacito', 'Luis Fonsi', 'Vida', '4:41', 'despacito.mp3', 'cover15.jpg', 'Latin'),
    ]

    cursor = conn.cursor()
    for song in sample_songs:
        cursor.execute(
            '''INSERT INTO songs (title, artist, album, duration, file_path, cover_image, genre)
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            song
        )

    conn.commit()
    conn.close()
    print(f"[DB] Seeded {len(sample_songs)} sample songs.")


# Initialize database when this module is imported
if __name__ == '__main__':
    init_db()
    seed_sample_songs()
