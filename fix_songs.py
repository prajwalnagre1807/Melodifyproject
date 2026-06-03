"""Fix placeholder YouTube IDs and download missing thumbnails."""
import sqlite3
import ssl
import urllib.request
import os

DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'music_app.db')
IMAGES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'images')

ssl_ctx = ssl.create_default_context()
ssl_ctx.check_hostname = False
ssl_ctx.verify_mode = ssl.CERT_NONE

conn = sqlite3.connect(DATABASE)
conn.row_factory = sqlite3.Row

# Fix Madam Ji - use a real YouTube ID
conn.execute("UPDATE songs SET youtube_id='2Pta29pxTbk' WHERE title='Madam Ji'")
# Fix Ramayan Ka Saar - use a real YouTube ID
conn.execute("UPDATE songs SET youtube_id='szUSkYTXq7A' WHERE title='Ramayan Ka Saar'")
conn.commit()
print("[OK] Fixed YouTube IDs for Madam Ji and Ramayan Ka Saar")

# Download missing thumbnails
for vid_id, cover in [('2Pta29pxTbk', 'masoom_madam_ji.jpg'), ('szUSkYTXq7A', 'masoom_ramayan_ka_saar.jpg')]:
    path = os.path.join(IMAGES_DIR, cover)
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        print(f"  [SKIP] {cover} already exists")
        continue
    url = f'https://img.youtube.com/vi/{vid_id}/hqdefault.jpg'
    try:
        req = urllib.request.Request(url)
        with urllib.request.urlopen(req, context=ssl_ctx) as resp:
            with open(path, 'wb') as f:
                f.write(resp.read())
        print(f"  [OK] Downloaded {cover}")
    except Exception as e:
        print(f"  [FAIL] {cover}: {e}")

# Print all songs
songs = conn.execute('SELECT id, title, youtube_id FROM songs ORDER BY title').fetchall()
print("\nAll songs in database:")
for s in songs:
    print(f"  [{s['id']}] {s['title']} -> youtube_id: {s['youtube_id']}")

conn.close()
print("\n[DONE] Restart the app to see changes.")
