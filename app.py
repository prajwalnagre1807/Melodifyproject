"""
app.py - Main Flask Application for Music Player
Handles all routing, session management, and API endpoints.
"""

from flask import (
    Flask, render_template, request, redirect,
    url_for, session, jsonify, flash
)
from database import (
    init_db, seed_sample_songs,
    create_user, authenticate_user,
    get_all_songs, get_song_by_id, search_songs,
    add_to_favorites, remove_from_favorites, get_favorites, is_favorite,
    create_playlist, get_user_playlists, get_playlist_songs,
    add_song_to_playlist, remove_song_from_playlist, delete_playlist, get_playlist_by_id,
    add_to_recently_played, get_recently_played
)
import os

# Initialize Flask app
app = Flask(__name__)
app.secret_key = 'music_app_secret_key_2026'  # Secret key for session management

# Ensure required directories exist
os.makedirs(os.path.join(app.static_folder, 'songs'), exist_ok=True)
os.makedirs(os.path.join(app.static_folder, 'images'), exist_ok=True)


# ==================== AUTH HELPERS ====================

def login_required(f):
    """Decorator to require login for protected routes."""
    from functools import wraps
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return decorated_function


# ==================== PAGE ROUTES ====================

@app.route('/')
def home():
    """Redirect to main player if logged in, otherwise to login."""
    if 'user_id' in session:
        return redirect(url_for('index'))
    return redirect(url_for('login'))


@app.route('/login', methods=['GET', 'POST'])
def login():
    """Handle user login - both form display and submission."""
    if request.method == 'POST':
        username = request.form.get('username', '').strip()
        password = request.form.get('password', '').strip()

        if not username or not password:
            flash('Please fill in all fields.', 'error')
            return render_template('login.html')

        user = authenticate_user(username, password)
        if user:
            # Store user info in session
            session['user_id'] = user['id']
            session['username'] = user['username']
            return redirect(url_for('index'))
        else:
            flash('Invalid username or password.', 'error')

    return render_template('login.html')


@app.route('/signup', methods=['GET', 'POST'])
def signup():
    """Handle user registration - both form display and submission."""
    if request.method == 'POST':
        username = request.form.get('username', '').strip()
        email = request.form.get('email', '').strip()
        password = request.form.get('password', '').strip()
        confirm_password = request.form.get('confirm_password', '').strip()

        # Validation
        if not all([username, email, password, confirm_password]):
            flash('Please fill in all fields.', 'error')
            return render_template('signup.html')

        if password != confirm_password:
            flash('Passwords do not match.', 'error')
            return render_template('signup.html')

        if len(password) < 6:
            flash('Password must be at least 6 characters.', 'error')
            return render_template('signup.html')

        # Create user
        result = create_user(username, email, password)
        if result is True:
            flash('Account created successfully! Please login.', 'success')
            return redirect(url_for('login'))
        else:
            flash(result, 'error')

    return render_template('signup.html')


@app.route('/logout')
def logout():
    """Clear session and redirect to login."""
    session.clear()
    return redirect(url_for('login'))


@app.route('/player')
@login_required
def index():
    """Main music player page."""
    songs = get_all_songs()
    playlists = get_user_playlists(session['user_id'])
    recently = get_recently_played(session['user_id'], limit=10)
    favorites = get_favorites(session['user_id'])
    fav_ids = [s['id'] for s in favorites]
    return render_template(
        'index.html',
        songs=songs,
        playlists=playlists,
        recently_played=recently,
        favorites=favorites,
        fav_ids=fav_ids,
        username=session.get('username', 'User')
    )


# ==================== API ROUTES ====================

@app.route('/api/songs')
@login_required
def api_get_songs():
    """API: Get all songs."""
    songs = get_all_songs()
    return jsonify(songs)


@app.route('/api/songs/<int:song_id>')
@login_required
def api_get_song(song_id):
    """API: Get a specific song by ID."""
    song = get_song_by_id(song_id)
    if song:
        return jsonify(song)
    return jsonify({'error': 'Song not found'}), 404


@app.route('/api/search')
@login_required
def api_search():
    """API: Search songs by title or artist."""
    query = request.args.get('q', '').strip()
    if not query:
        return jsonify([])
    results = search_songs(query)
    return jsonify(results)


@app.route('/api/favorites', methods=['GET'])
@login_required
def api_get_favorites():
    """API: Get user's favorite songs."""
    favorites = get_favorites(session['user_id'])
    return jsonify(favorites)


@app.route('/api/favorites/toggle', methods=['POST'])
@login_required
def api_toggle_favorite():
    """API: Toggle a song in/out of favorites."""
    data = request.get_json()
    song_id = data.get('song_id')
    if not song_id:
        return jsonify({'error': 'Missing song_id'}), 400

    user_id = session['user_id']
    if is_favorite(user_id, song_id):
        remove_from_favorites(user_id, song_id)
        return jsonify({'status': 'removed', 'is_favorite': False})
    else:
        add_to_favorites(user_id, song_id)
        return jsonify({'status': 'added', 'is_favorite': True})


@app.route('/api/recently-played', methods=['GET'])
@login_required
def api_recently_played():
    """API: Get recently played songs."""
    songs = get_recently_played(session['user_id'])
    return jsonify(songs)


@app.route('/api/recently-played', methods=['POST'])
@login_required
def api_add_recently_played():
    """API: Record a song as recently played."""
    data = request.get_json()
    song_id = data.get('song_id')
    if song_id:
        add_to_recently_played(session['user_id'], song_id)
        return jsonify({'status': 'ok'})
    return jsonify({'error': 'Missing song_id'}), 400


@app.route('/api/playlists', methods=['GET'])
@login_required
def api_get_playlists():
    """API: Get user's playlists."""
    playlists = get_user_playlists(session['user_id'])
    return jsonify(playlists)


@app.route('/api/playlists', methods=['POST'])
@login_required
def api_create_playlist():
    """API: Create a new playlist."""
    data = request.get_json()
    name = data.get('name', '').strip()
    description = data.get('description', '').strip()

    if not name:
        return jsonify({'error': 'Playlist name is required'}), 400

    playlist_id = create_playlist(session['user_id'], name, description)
    if playlist_id:
        return jsonify({'status': 'created', 'playlist_id': playlist_id})
    return jsonify({'error': 'Failed to create playlist'}), 500


@app.route('/api/playlists/<int:playlist_id>/songs', methods=['GET'])
@login_required
def api_get_playlist_songs(playlist_id):
    """API: Get all songs in a playlist."""
    songs = get_playlist_songs(playlist_id)
    playlist = get_playlist_by_id(playlist_id)
    return jsonify({'playlist': playlist, 'songs': songs})


@app.route('/api/playlists/<int:playlist_id>/songs', methods=['POST'])
@login_required
def api_add_to_playlist(playlist_id):
    """API: Add a song to a playlist."""
    data = request.get_json()
    song_id = data.get('song_id')
    if not song_id:
        return jsonify({'error': 'Missing song_id'}), 400

    result = add_song_to_playlist(playlist_id, song_id)
    if result:
        return jsonify({'status': 'added'})
    return jsonify({'error': 'Song already in playlist'}), 409


@app.route('/api/playlists/<int:playlist_id>/songs/<int:song_id>', methods=['DELETE'])
@login_required
def api_remove_from_playlist(playlist_id, song_id):
    """API: Remove a song from a playlist."""
    remove_song_from_playlist(playlist_id, song_id)
    return jsonify({'status': 'removed'})


@app.route('/api/playlists/<int:playlist_id>', methods=['DELETE'])
@login_required
def api_delete_playlist(playlist_id):
    """API: Delete a playlist."""
    delete_playlist(playlist_id, session['user_id'])
    return jsonify({'status': 'deleted'})


# ==================== APP STARTUP ====================

if __name__ == '__main__':
    # Initialize database and seed sample data
    init_db()
    seed_sample_songs()
    print("\n[*] Music Player App is running!")
    print("   Open http://127.0.0.1:5000 in your browser\n")
    app.run(debug=True, port=5000)
