"""
Script to add Masoom Sharma songs to the Melodify database.
Downloads YouTube thumbnails and registers songs with YouTube IDs.
"""

import sqlite3
import os
import ssl
import urllib.request

# Bypass SSL verification (Windows certificate issue)
ssl_ctx = ssl.create_default_context()
ssl_ctx.check_hostname = False
ssl_ctx.verify_mode = ssl.CERT_NONE

DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'music_app.db')
IMAGES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'images')

# Songs sorted alphabetically by title
songs = [
    {
        "title": "Bhai Bhai",
        "artist": "Masoom Sharma ft. Girik Aman",
        "album": "Bhai Bhai",
        "genre": "Haryanvi",
        "duration": "3:30",
        "youtube_id": "_G-Cu41dSRw",
        "thumbnail": "https://img.youtube.com/vi/_G-Cu41dSRw/hqdefault.jpg",
        "cover": "masoom_bhai_bhai.jpg"
    },
    {
        "title": "Grenade",
        "artist": "Masoom Sharma ft. Ashu Twinkle",
        "album": "Grenade",
        "genre": "Haryanvi",
        "duration": "3:45",
        "youtube_id": "1N-AjDfBz-M",
        "thumbnail": "https://img.youtube.com/vi/1N-AjDfBz-M/hqdefault.jpg",
        "cover": "masoom_grenade.jpg"
    },
    {
        "title": "Kholu Teri Pol",
        "artist": "Masoom Sharma",
        "album": "Kholu Teri Pol",
        "genre": "Haryanvi",
        "duration": "3:20",
        "youtube_id": "LCYYF1daVao",
        "thumbnail": "https://img.youtube.com/vi/LCYYF1daVao/hqdefault.jpg",
        "cover": "masoom_kholu_teri_pol.jpg"
    },
    {
        "title": "Madam Ji",
        "artist": "Masoom Sharma",
        "album": "Madam Ji",
        "genre": "Haryanvi",
        "duration": "3:35",
        "youtube_id": "example2",
        "thumbnail": "https://img.youtube.com/vi/example2/hqdefault.jpg",
        "cover": "masoom_madam_ji.jpg"
    },
    {
        "title": "Propose",
        "artist": "Masoom Sharma",
        "album": "Propose",
        "genre": "Haryanvi",
        "duration": "3:40",
        "youtube_id": "-A34ZHoamds",
        "thumbnail": "https://img.youtube.com/vi/-A34ZHoamds/hqdefault.jpg",
        "cover": "masoom_propose.jpg"
    },
    {
        "title": "Ramayan Ka Saar",
        "artist": "Masoom Sharma",
        "album": "Ramayan Ka Saar",
        "genre": "Haryanvi",
        "duration": "4:00",
        "youtube_id": "example1",
        "thumbnail": "https://img.youtube.com/vi/example1/hqdefault.jpg",
        "cover": "masoom_ramayan_ka_saar.jpg"
    },
    {
        "title": "Ravan Ka Chela",
        "artist": "Masoom Sharma",
        "album": "Ravan Ka Chela",
        "genre": "Haryanvi",
        "duration": "3:50",
        "youtube_id": "HM4WhypFDhE",
        "thumbnail": "https://img.youtube.com/vi/HM4WhypFDhE/hqdefault.jpg",
        "cover": "masoom_ravan_ka_chela.jpg"
    },
    {
        "title": "Sir Pe Mod",
        "artist": "Masoom Sharma",
        "album": "Sir Pe Mod",
        "genre": "Haryanvi",
        "duration": "3:25",
        "youtube_id": "zhGaW1BEe_c",
        "thumbnail": "https://img.youtube.com/vi/zhGaW1BEe_c/hqdefault.jpg",
        "cover": "masoom_sir_pe_mod.jpg"
    },
    {
        "title": "Warning",
        "artist": "Masoom Sharma ft. Swara Verma",
        "album": "Warning",
        "genre": "Haryanvi",
        "duration": "3:55",
        "youtube_id": "ZeaqjybbzzM",
        "thumbnail": "https://img.youtube.com/vi/ZeaqjybbzzM/hqdefault.jpg",
        "cover": "masoom_warning.jpg"
    },
    {
        "title": "Yaha Ke Bahubali",
        "artist": "Masoom Sharma",
        "album": "Yaha Ke Bahubali",
        "genre": "Haryanvi",
        "duration": "4:10",
        "youtube_id": "9zjz1_Kuvsw",
        "thumbnail": "https://img.youtube.com/vi/9zjz1_Kuvsw/hqdefault.jpg",
        "cover": "masoom_yaha_ke_bahubali.jpg"
    },
]


def add_youtube_id_column():
    """Add youtube_id column to songs table if it doesn't exist."""
    conn = sqlite3.connect(DATABASE)
    cursor = conn.cursor()
    
    # Check if column exists
    cursor.execute("PRAGMA table_info(songs)")
    columns = [col[1] for col in cursor.fetchall()]
    
    if 'youtube_id' not in columns:
        cursor.execute("ALTER TABLE songs ADD COLUMN youtube_id TEXT DEFAULT ''")
        print("[DB] Added youtube_id column to songs table.")
    
    conn.commit()
    conn.close()


def download_thumbnails():
    """Download YouTube thumbnails as cover images."""
    os.makedirs(IMAGES_DIR, exist_ok=True)
    
    for song in songs:
        cover_path = os.path.join(IMAGES_DIR, song['cover'])
        if os.path.exists(cover_path):
            print(f"  [SKIP] {song['cover']} already exists")
            continue
        
        try:
            req = urllib.request.Request(song['thumbnail'])
            with urllib.request.urlopen(req, context=ssl_ctx) as response:
                with open(cover_path, 'wb') as f:
                    f.write(response.read())
            print(f"  [OK] Downloaded {song['cover']}")
        except Exception as e:
            print(f"  [FAIL] Could not download {song['cover']}: {e}")


def clear_old_songs():
    """Remove all existing songs from the database."""
    conn = sqlite3.connect(DATABASE)
    conn.execute("DELETE FROM playlist_songs")
    conn.execute("DELETE FROM favorites")
    conn.execute("DELETE FROM recently_played")
    conn.execute("DELETE FROM songs")
    conn.commit()
    conn.close()
    print("[DB] Cleared old songs.")


def insert_songs():
    """Insert the new songs into the database."""
    conn = sqlite3.connect(DATABASE)
    cursor = conn.cursor()
    
    for song in songs:
        cursor.execute(
            '''INSERT INTO songs (title, artist, album, duration, file_path, cover_image, genre, youtube_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
            (
                song['title'],
                song['artist'],
                song['album'],
                song['duration'],
                '',  # no local file
                song['cover'],
                song['genre'],
                song['youtube_id']
            )
        )
    
    conn.commit()
    conn.close()
    print(f"[DB] Inserted {len(songs)} Masoom Sharma songs.")


if __name__ == '__main__':
    print("=" * 50)
    print("  Adding Masoom Sharma Songs to Melodify")
    print("=" * 50)
    
    print("\n[1/4] Adding youtube_id column...")
    add_youtube_id_column()
    
    print("\n[2/4] Downloading thumbnails...")
    download_thumbnails()
    
    print("\n[3/4] Clearing old sample songs...")
    clear_old_songs()
    
    print("\n[4/4] Inserting new songs...")
    insert_songs()
    
    print("\n[DONE] All 10 songs have been added.")
    print("   Now run: python app.py")
